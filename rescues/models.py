from django.conf import settings
from django.db import models
from django.contrib.auth.models import User


class AnimalCategory(models.Model):
    name = models.CharField(max_length=100, unique=True)
    def __str__(self): return self.name


class RescueRequest(models.Model):
    STATUS_CHOICES = [("pending", "Pending"), ("verified", "Verified"), ("assigned", "Assigned"), ("in_progress", "In Progress"), ("rescued", "Rescued"), ("transferred", "Transferred"), ("closed", "Closed"), ("rejected", "Rejected")]
    URGENCY_CHOICES = [("low", "Low"), ("medium", "Medium"), ("high", "High"), ("critical", "Critical")]
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rescue_reports")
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
    def __str__(self): return f"Rescue #{self.pk} - {self.category.name}"


class RescueAssignment(models.Model):
    rescue = models.ForeignKey(RescueRequest, on_delete=models.CASCADE, related_name="assignments")
    rescuer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rescue_assignments")
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="made_assignments")
    active = models.BooleanField(default=True)
    assigned_at = models.DateTimeField(auto_now_add=True)
    class Meta: ordering = ["-assigned_at"]
    def __str__(self): return f"{self.rescue} → {self.rescuer}"


class RescueUpdate(models.Model):
    rescue = models.ForeignKey(RescueRequest, on_delete=models.CASCADE, related_name="updates")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    status = models.CharField(max_length=20, choices=RescueRequest.STATUS_CHOICES)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta: ordering = ["-created_at"]


class LostFoundReport(models.Model):
    TYPE_CHOICES = [("lost", "Lost"), ("found", "Found")]
    STATUS_CHOICES = [("open", "Open"), ("matched", "Matched"), ("resolved", "Resolved"), ("closed", "Closed")]
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="lost_found_reports")
    report_type = models.CharField(max_length=8, choices=TYPE_CHOICES)
    species = models.CharField(max_length=80)
    description = models.TextField()
    image = models.ImageField(upload_to="lost_found/", blank=True, null=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    location = models.CharField(max_length=255)
    event_date = models.DateField()
    contact_phone = models.CharField(max_length=30)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="open")
    created_at = models.DateTimeField(auto_now_add=True)
    def __str__(self): return f"{self.get_report_type_display()}: {self.species} at {self.location}"


class AdoptionListing(models.Model):
    STATUS_CHOICES = [("available", "Available"), ("pending", "Application pending"), ("adopted", "Adopted"), ("unavailable", "Unavailable")]
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="adoption_listings")
    name = models.CharField(max_length=100)
    species = models.CharField(max_length=80)
    age = models.CharField(max_length=50, blank=True)
    description = models.TextField()
    image = models.ImageField(upload_to="adoption/", blank=True, null=True)
    location = models.CharField(max_length=255)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="available")
    created_at = models.DateTimeField(auto_now_add=True)
    def __str__(self): return f"{self.name} ({self.species})"


class AdoptionApplication(models.Model):
    STATUS_CHOICES = [("pending", "Pending"), ("approved", "Approved"), ("rejected", "Rejected")]
    listing = models.ForeignKey(AdoptionListing, on_delete=models.CASCADE, related_name="applications")
    applicant = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="adoption_applications")
    message = models.TextField()
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default="pending")
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta: unique_together = [("listing", "applicant")]
    def __str__(self): return f"{self.applicant} → {self.listing}"


class DirectoryPlace(models.Model):
    TYPE_CHOICES = [("shelter", "Shelter"), ("veterinary", "Veterinary clinic")]
    name = models.CharField(max_length=160)
    place_type = models.CharField(max_length=12, choices=TYPE_CHOICES)
    description = models.TextField(blank=True)
    address = models.CharField(max_length=255)
    phone = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6)
    longitude = models.DecimalField(max_digits=9, decimal_places=6)
    opening_hours = models.CharField(max_length=120, blank=True)
    active = models.BooleanField(default=True)
    def __str__(self): return f"{self.name} ({self.get_place_type_display()})"


class MedicalRecord(models.Model):
    animal_name = models.CharField(max_length=100, blank=True)
    rescue = models.ForeignKey(RescueRequest, on_delete=models.SET_NULL, null=True, blank=True, related_name="medical_records")
    animal_category = models.ForeignKey(AnimalCategory, on_delete=models.SET_NULL, null=True, blank=True)
    veterinarian = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="medical_records")
    diagnosis = models.TextField()
    treatment = models.TextField(blank=True)
    vaccination = models.CharField(max_length=160, blank=True)
    follow_up_date = models.DateField(null=True, blank=True)
    recorded_at = models.DateTimeField(auto_now_add=True)
    def __str__(self): return f"Medical record: {self.animal_name or self.rescue_id}"


class Notification(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="petrescue_notifications")
    message = models.CharField(max_length=255)
    url = models.CharField(max_length=255, blank=True)
    read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta: ordering = ["-created_at"]
