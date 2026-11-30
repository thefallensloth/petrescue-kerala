# PetRescue Kerala

AI-assisted animal rescue and welfare management platform for Kerala.

## Setup

```bash
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Open http://127.0.0.1:8000/

## Implemented

- Django project structure
- Public registration and login
- Rescue request submission
- Image upload support
- Rescue request list
- Urgency and status management
- Django administration
