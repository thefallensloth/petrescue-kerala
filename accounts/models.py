from django.contrib.auth.models import User
from django.db import models


class UserProfile(models.Model):
    ROLE_CHOICES = [("public", "Public user"), ("rescuer", "Rescuer"), ("veterinarian", "Veterinarian")]
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="public")
    phone = models.CharField(max_length=30, blank=True)
    organisation = models.CharField(max_length=160, blank=True)
    approved = models.BooleanField(default=False, help_text="Staff should approve rescuer/veterinarian accounts.")

    def __str__(self):
        return f"{self.user.username} ({self.get_role_display()})"
