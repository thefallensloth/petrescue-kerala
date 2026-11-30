from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User
from .models import UserProfile

class RegistrationForm(UserCreationForm):
    email = forms.EmailField(required=True)
    role = forms.ChoiceField(choices=UserProfile.ROLE_CHOICES)
    phone = forms.CharField(max_length=30, required=False)
    organisation = forms.CharField(max_length=160, required=False)

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ("username", "email", "role", "phone", "organisation")
