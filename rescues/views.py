from functools import wraps
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from .forms import (RescueRequestForm, RescueUpdateForm, LostFoundForm, AdoptionListingForm,
                    AdoptionApplicationForm, DirectoryPlaceForm, MedicalRecordForm)
from .models import (RescueRequest, RescueAssignment, RescueUpdate, LostFoundReport, AdoptionListing,
                     AdoptionApplication, DirectoryPlace, MedicalRecord, Notification)
from accounts.models import UserProfile


def user_profile(user):
    return UserProfile.objects.get_or_create(user=user)[0]


def roles_required(*roles):
    def decorator(view):
        @wraps(view)
        @login_required
        def wrapped(request, *args, **kwargs):
            profile = user_profile(request.user)
            if not request.user.is_staff and (profile.role not in roles or not profile.approved):
                return HttpResponseForbidden("Your account does not have permission for this action.")
            return view(request, *args, **kwargs)
        return wrapped
    return decorator


def create_request(request):
    if request.method == "POST":
        form = RescueRequestForm(request.POST, request.FILES)
        if form.is_valid():
            rescue = form.save(commit=False)
            rescue.reporter = request.user
            rescue.save()
            messages.success(request, "Rescue report submitted.")
            return redirect("rescue_list")
    else:
        form = RescueRequestForm()
    return render(request, "rescues/form.html", {"form": form, "title": "Report an animal"})

@login_required
def request_list(request):
    if request.user.is_staff:
        rescues = RescueRequest.objects.select_related("category", "reporter").all()
    elif user_profile(request.user).role == "rescuer":
        rescues = RescueRequest.objects.filter(assignments__rescuer=request.user, assignments__active=True)
    else:
        rescues = RescueRequest.objects.filter(reporter=request.user)
    return render(request, "rescues/list.html", {"rescues": rescues.order_by("-created_at"), "can_assign": request.user.is_staff})

@login_required
def assignment_board(request):
    profile = user_profile(request.user)
    if request.user.is_staff:
        rescues = RescueRequest.objects.exclude(status__in=["closed", "rejected"])
    elif profile.role == "rescuer" and profile.approved:
        rescues = RescueRequest.objects.filter(status__in=["pending", "verified", "assigned", "in_progress"])
    else:
        return HttpResponseForbidden("Approved rescuers and administrators only.")
    return render(request, "rescues/assignments.html", {"rescues": rescues.select_related("category", "reporter").order_by("-created_at")})

@roles_required("rescuer")
def assign_rescuer(request, pk):
    rescue = get_object_or_404(RescueRequest, pk=pk)
    if request.method != "POST": return redirect("assignment_board")
    if not request.user.is_staff and not user_profile(request.user).approved:
        return HttpResponseForbidden("Only approved rescuers can accept assignments.")
    if not request.user.is_staff and rescue.assignments.filter(active=True).exists():
        messages.warning(request, "This request has already been assigned.")
        return redirect("assignment_board")
    RescueAssignment.objects.filter(rescue=rescue, active=True).update(active=False)
    RescueAssignment.objects.create(rescue=rescue, rescuer=request.user, assigned_by=request.user)
    rescue.status = "assigned"
    rescue.save(update_fields=["status", "updated_at"])
    Notification.objects.create(user=rescue.reporter, message=f"A rescuer has accepted rescue request #{rescue.pk}.", url=reverse("rescue_list"))
    messages.success(request, "Rescue assignment accepted.")
    return redirect("assignment_board")

@login_required
def update_rescue(request, pk):
    rescue = get_object_or_404(RescueRequest, pk=pk)
    allowed = request.user.is_staff or rescue.assignments.filter(rescuer=request.user, active=True).exists()
    if not allowed: return HttpResponseForbidden("Only the assigned rescuer or an administrator can update this rescue.")
    if request.method == "POST":
        form = RescueUpdateForm(request.POST)
        if form.is_valid():
            update = form.save(commit=False); update.rescue = rescue; update.author = request.user; update.save()
            rescue.status = update.status; rescue.save(update_fields=["status", "updated_at"])
            Notification.objects.create(user=rescue.reporter, message=f"Rescue #{rescue.pk} status: {rescue.get_status_display()}.", url=reverse("rescue_list"))
            messages.success(request, "Rescue progress updated.")
            return redirect("rescue_list")
    else: form = RescueUpdateForm(initial={"status": rescue.status})
    return render(request, "rescues/form.html", {"form": form, "title": f"Update rescue #{rescue.pk}"})

@login_required
def lost_found_list(request):
    reports = LostFoundReport.objects.select_related("reporter").order_by("-created_at")
    kind = request.GET.get("type")
    if kind in ("lost", "found"): reports = reports.filter(report_type=kind)
    return render(request, "rescues/lost_found.html", {"reports": reports})

@login_required
def lost_found_create(request):
    if request.method == "POST":
        form = LostFoundForm(request.POST, request.FILES)
        if form.is_valid():
            item = form.save(commit=False); item.reporter = request.user; item.save()
            messages.success(request, "Lost/found report published.")
            return redirect("lost_found_list")
    else: form = LostFoundForm()
    return render(request, "rescues/form.html", {"form": form, "title": "Lost or found animal"})

@login_required
def adoption_list(request):
    listings = AdoptionListing.objects.select_related("created_by").order_by("-created_at")
    return render(request, "rescues/adoption_list.html", {"listings": listings})

@roles_required("rescuer")
def adoption_create(request):
    if request.method == "POST":
        form = AdoptionListingForm(request.POST, request.FILES)
        if form.is_valid():
            listing = form.save(commit=False); listing.created_by = request.user; listing.save()
            messages.success(request, "Adoption listing published.")
            return redirect("adoption_list")
    else: form = AdoptionListingForm()
    return render(request, "rescues/form.html", {"form": form, "title": "Create adoption listing"})

@login_required
def adoption_apply(request, pk):
    listing = get_object_or_404(AdoptionListing, pk=pk, status="available")
    if listing.created_by_id == request.user.id:
        messages.error(request, "You cannot apply to adopt your own listing.")
        return redirect("adoption_list")
    if request.method == "POST":
        form = AdoptionApplicationForm(request.POST)
        if form.is_valid():
            application, created = AdoptionApplication.objects.get_or_create(listing=listing, applicant=request.user, defaults={"message": form.cleaned_data["message"]})
            if created:
                listing.status = "pending"; listing.save(update_fields=["status"])
                Notification.objects.create(user=listing.created_by, message=f"New adoption application for {listing.name}.", url=reverse("adoption_list"))
                messages.success(request, "Adoption application sent.")
            else: messages.info(request, "You have already applied for this animal.")
            return redirect("adoption_list")
    else: form = AdoptionApplicationForm()
    return render(request, "rescues/form.html", {"form": form, "title": f"Apply to adopt {listing.name}"})

@roles_required("rescuer")
def directory_manage(request):
    places = DirectoryPlace.objects.all().order_by("name")
    if request.method == "POST":
        form = DirectoryPlaceForm(request.POST)
        if form.is_valid(): form.save(); messages.success(request, "Directory location saved."); return redirect("directory")
    else: form = DirectoryPlaceForm()
    return render(request, "rescues/directory.html", {"places": places, "form": form, "can_manage": True})

@login_required
def directory(request):
    places = DirectoryPlace.objects.filter(active=True).order_by("place_type", "name")
    return render(request, "rescues/directory.html", {"places": places, "can_manage": False})

@roles_required("veterinarian")
def medical_create(request):
    if request.method == "POST":
        form = MedicalRecordForm(request.POST)
        if form.is_valid():
            record = form.save(commit=False); record.veterinarian = request.user; record.save()
            messages.success(request, "Medical record saved.")
            return redirect("medical_list")
    else: form = MedicalRecordForm()
    return render(request, "rescues/form.html", {"form": form, "title": "Add medical record"})

@login_required
def medical_list(request):
    profile = user_profile(request.user)
    if request.user.is_staff or (profile.role == "veterinarian" and profile.approved): records = MedicalRecord.objects.all()
    else: records = MedicalRecord.objects.filter(rescue__reporter=request.user)
    return render(request, "rescues/medical_list.html", {"records": records.select_related("rescue", "animal_category", "veterinarian")})

@login_required
def classify_image(request):
    result = None
    if request.method == "POST" and request.FILES.get("image"):
        from .services.image_classifier import classify_image_file
        result = classify_image_file(request.FILES["image"])
    return render(request, "rescues/classifier.html", {"result": result})

@login_required
def mark_notifications_read(request):
    if request.method == "POST": Notification.objects.filter(user=request.user, read=False).update(read=True)
    return redirect("dashboard")
