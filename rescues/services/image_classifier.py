"""Optional pretrained image classifier integration.

Set PETRESCUE_IMAGE_MODEL to a Hugging Face image-classification model and
install transformers + torch to enable inference. This is a triage aid only,
not veterinary advice or a diagnosis. No image is sent to a remote API by this
application; model weights may be downloaded by Transformers on first use.
"""
from django.conf import settings


def classify_image_file(uploaded_file):
    model_name = getattr(settings, "PETRESCUE_IMAGE_MODEL", "")
    if not model_name:
        return {"available": False, "message": "Image assistance is not configured. A rescuer or veterinarian should review the photo."}
    try:
        from transformers import pipeline
        classifier = pipeline("image-classification", model=model_name)
        predictions = classifier(uploaded_file)
        return {"available": True, "predictions": predictions[:3], "message": "Automated suggestions only; not a diagnosis."}
    except ImportError:
        return {"available": False, "message": "Optional AI dependencies are missing. Install transformers and torch, then configure PETRESCUE_IMAGE_MODEL."}
    except Exception:
        return {"available": False, "message": "The configured model could not process this image. Please ask a human rescuer to review it."}
