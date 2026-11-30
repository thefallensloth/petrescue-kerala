from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from accounts.models import UserProfile
from .models import AnimalCategory, RescueRequest, AdoptionListing

class PetRescueWorkflowTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="reporter", password="safe-test-password")
        UserProfile.objects.create(user=self.user, role="public", approved=True)
        self.category = AnimalCategory.objects.create(name="Dog")

    def test_public_can_open_dashboard_and_directory(self):
        self.client.login(username="reporter", password="safe-test-password")
        self.assertEqual(self.client.get(reverse("dashboard")).status_code, 200)
        self.assertEqual(self.client.get(reverse("directory")).status_code, 200)

    def test_rescue_is_private_to_reporter(self):
        RescueRequest.objects.create(reporter=self.user, category=self.category, description="Needs help", latitude=10.0, longitude=76.0, address="Kochi")
        self.client.login(username="reporter", password="safe-test-password")
        response = self.client.get(reverse("rescue_list"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Kochi")

    def test_adoption_listing_page_loads(self):
        AdoptionListing.objects.create(created_by=self.user, name="Milo", species="Cat", description="Friendly", location="Kochi")
        self.client.login(username="reporter", password="safe-test-password")
        self.assertEqual(self.client.get(reverse("adoption_list")).status_code, 200)
