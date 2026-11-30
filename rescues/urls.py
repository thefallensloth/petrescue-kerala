from django.urls import path
from . import views

urlpatterns = [
    path("", views.request_list, name="rescue_list"),
    path("new/", views.create_request, name="create_rescue"),
]
