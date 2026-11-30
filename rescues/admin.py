from django.contrib import admin
from .models import (AnimalCategory, RescueRequest, RescueAssignment, RescueUpdate, LostFoundReport,
                     AdoptionListing, AdoptionApplication, DirectoryPlace, MedicalRecord, Notification)

@admin.register(RescueRequest)
class RescueRequestAdmin(admin.ModelAdmin):
    list_display = ("id", "category", "reporter", "urgency", "status", "created_at")
    list_filter = ("status", "urgency", "category")
    search_fields = ("address", "description", "reporter__username")

for model in (AnimalCategory, RescueAssignment, RescueUpdate, LostFoundReport, AdoptionListing,
              AdoptionApplication, DirectoryPlace, MedicalRecord, Notification):
    admin.site.register(model)
