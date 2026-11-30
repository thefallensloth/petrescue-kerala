from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.contrib import messages
from django.shortcuts import render, redirect
from rescues.models import RescueRequest, AdoptionListing, LostFoundReport, Notification
from .forms import RegistrationForm
from .models import UserProfile


def home(request):
    return render(request, "accounts/home.html")


@login_required
def dashboard(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    if request.user.is_staff:
        rescues = RescueRequest.objects.all()
    elif profile.role == "rescuer":
        rescues = RescueRequest.objects.filter(assignment__rescuer=request.user)
    else:
        rescues = RescueRequest.objects.filter(reporter=request.user)
    context = {
        "profile": profile,
        "rescue_count": rescues.count(),
        "pending_count": rescues.filter(status="pending").count(),
        "adoption_count": AdoptionListing.objects.filter(status="available").count(),
        "lost_count": LostFoundReport.objects.filter(status="open").count(),
        "notifications": Notification.objects.filter(user=request.user)[:5],
    }
    return render(request, "accounts/dashboard.html", context)


def register(request):
    if request.method == "POST":
        form = RegistrationForm(request.POST)
        if form.is_valid():
            user = form.save()
            role = form.cleaned_data["role"]
            UserProfile.objects.create(
                user=user, role=role, phone=form.cleaned_data["phone"],
                organisation=form.cleaned_data["organisation"], approved=(role == "public"),
            )
            login(request, user)
            if role != "public":
                messages.info(request, "Your professional account is awaiting administrator approval.")
            return redirect("dashboard")
    else:
        form = RegistrationForm()
    return render(request, "accounts/register.html", {"form": form})
