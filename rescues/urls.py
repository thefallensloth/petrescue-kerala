from django.urls import path
from . import views

urlpatterns = [
    path("", views.request_list, name="rescue_list"),
    path("new/", views.create_request, name="create_rescue"),
    path("assignments/", views.assignment_board, name="assignment_board"),
    path("<int:pk>/assign/", views.assign_rescuer, name="assign_rescuer"),
    path("<int:pk>/update/", views.update_rescue, name="update_rescue"),
    path("lost-found/", views.lost_found_list, name="lost_found_list"),
    path("lost-found/new/", views.lost_found_create, name="lost_found_create"),
    path("adoption/", views.adoption_list, name="adoption_list"),
    path("adoption/new/", views.adoption_create, name="adoption_create"),
    path("adoption/<int:pk>/apply/", views.adoption_apply, name="adoption_apply"),
    path("directory/", views.directory, name="directory"),
    path("directory/manage/", views.directory_manage, name="directory_manage"),
    path("medical/", views.medical_list, name="medical_list"),
    path("medical/new/", views.medical_create, name="medical_create"),
    path("image-assistant/", views.classify_image, name="classify_image"),
    path("notifications/read/", views.mark_notifications_read, name="mark_notifications_read"),
]
