from django.contrib.auth.decorators import login_required
from django.shortcuts import render, redirect
from django import forms
from .models import RescueRequest


class RescueRequestForm(forms.ModelForm):
    class Meta:
        model = RescueRequest
        fields = ["category", "description", "image", "latitude", "longitude", "address", "urgency"]
        widgets = {
            "description": forms.Textarea(attrs={"class": "form-control", "rows": 4}),
            "address": forms.TextInput(attrs={"class": "form-control"}),
            "latitude": forms.NumberInput(attrs={"class": "form-control", "step": "0.000001"}),
            "longitude": forms.NumberInput(attrs={"class": "form-control", "step": "0.000001"}),
        }


@login_required
def create_request(request):
    if request.method == "POST":
        form = RescueRequestForm(request.POST, request.FILES)
        if form.is_valid():
            rescue = form.save(commit=False)
            rescue.reporter = request.user
            rescue.save()
            return redirect("rescue_list")
    else:
        form = RescueRequestForm()
    return render(request, "rescues/create.html", {"form": form})


@login_required
def request_list(request):
    rescues = RescueRequest.objects.filter(reporter=request.user).order_by("-created_at")
    return render(request, "rescues/list.html", {"rescues": rescues})
