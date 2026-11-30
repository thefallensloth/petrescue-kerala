# PetRescue Kerala

A Django web application for animal rescue reporting and welfare coordination.

## Run locally

```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Open http://127.0.0.1:8000/ and use `/admin/` to add animal categories, approve professional accounts, and manage records. The SQLite database is created locally.

## Implemented modules

1. **Roles and rescue assignment:** public/rescuer/veterinarian profiles, staff approval, assignment board, status updates and notifications.
2. **Lost and found:** searchable by report type with location, date, photo and contact fields.
3. **Adoption:** listings and logged-in application workflow.
4. **Shelter/veterinary directory:** contact details, coordinates and map display.
5. **Maps:** Leaflet + OpenStreetMap markers for directory locations.
6. **Medical records:** veterinary records with treatment, vaccination and follow-up date fields; professional access requires approval.
7. **Image assistance:** optional Hugging Face Transformers integration. Configure `PETRESCUE_IMAGE_MODEL` and install a compatible `torch` + `transformers` setup to enable model inference. Without it, the page clearly reports the feature unavailable. This is not a diagnosis.
8. **Dashboard/notifications:** role-aware counts and in-app notification list.

## Data migration note

This branch adds the complete model set. Run `python manage.py makemigrations accounts rescues` once, then `python manage.py migrate`. For coursework, keep local databases and uploaded animal photos private; sample data should not contain real personal contact information.

## Security / deployment

This is a student development build. Before public deployment, move `SECRET_KEY` to an environment variable, set `DEBUG=False`, configure production `ALLOWED_HOSTS`, HTTPS, email, backups, and access controls. Validate any institution-specific privacy requirements.
