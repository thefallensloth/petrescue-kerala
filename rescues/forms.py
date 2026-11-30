from django import forms
from .models import (RescueRequest, RescueUpdate, LostFoundReport, AdoptionListing,
                     AdoptionApplication, DirectoryPlace, MedicalRecord)

class StyledModelForm(forms.ModelForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            field.widget.attrs.setdefault("class", "form-control")

class RescueRequestForm(StyledModelForm):
    class Meta:
        model = RescueRequest
        fields = ["category", "description", "image", "latitude", "longitude", "address", "urgency"]
        widgets = {"description": forms.Textarea(attrs={"rows": 4}), "latitude": forms.NumberInput(attrs={"step": "0.000001"}), "longitude": forms.NumberInput(attrs={"step": "0.000001"})}

class RescueUpdateForm(StyledModelForm):
    class Meta:
        model = RescueUpdate
        fields = ["status", "note"]

class LostFoundForm(StyledModelForm):
    class Meta:
        model = LostFoundReport
        fields = ["report_type", "species", "description", "image", "latitude", "longitude", "location", "event_date", "contact_phone"]
        widgets = {"event_date": forms.DateInput(attrs={"type": "date"}), "description": forms.Textarea(attrs={"rows": 3})}

class AdoptionListingForm(StyledModelForm):
    class Meta:
        model = AdoptionListing
        fields = ["name", "species", "age", "description", "image", "location"]

class AdoptionApplicationForm(StyledModelForm):
    class Meta:
        model = AdoptionApplication
        fields = ["message"]
        widgets = {"message": forms.Textarea(attrs={"rows": 3})}

class DirectoryPlaceForm(StyledModelForm):
    class Meta:
        model = DirectoryPlace
        fields = ["name", "place_type", "description", "address", "phone", "email", "latitude", "longitude", "opening_hours", "active"]

class MedicalRecordForm(StyledModelForm):
    class Meta:
        model = MedicalRecord
        fields = ["animal_name", "rescue", "animal_category", "diagnosis", "treatment", "vaccination", "follow_up_date"]
        widgets = {"follow_up_date": forms.DateInput(attrs={"type": "date"})}
