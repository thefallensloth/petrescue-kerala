from django.contrib import admin
from django.db import models

class AnimalCategory(models.Model):
    name = models.CharField(max_length=100)
    def __str__(self):
        return self.name


class RescueRequest(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"), ("verified", "Verified"),
        ("assigned", "Assigned"), ("in_progress", "In Progress"),
        ("rescued", "Rescued"), ("transferred", "Transferred"),
        ("closed", "Closed"), ("rejected", "Rejected"),
    ]
    URGENCY_CHOICES = [("low", "Low"), ("medium", "Medium"), ("high", "High"), ("critical", "Critical")]
    reporter = models.ForeignKey("auth.User", on_delete=models.CASCADE)
    category = models.ForeignKey(AnimalCategory, on_delete=models.PROTECT)
    description = models.TextField()
    image = models.ImageField(upload_to="rescue_images/", blank=True, null=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6)
    longitude = models.DecimalField(max_digits=9, decimal_places=6)
    address = models.CharField(max_length=255)
    urgency = models.CharField(max_length=10, choices=URGENCY_CHOICES, default="medium")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Rescue #{self.id} - {self.category.name}"


admin.site.register(AnimalCategory)
admin.site.register(RescueRequest)
