import os
import json
import urllib.request

NODE_URL = os.getenv("NODE_URL", "http://localhost:3000/api")


GET_STATS_SCHEMA = {
    "type": "function",
    "name": "get_stats",
    "description": "שליפת נתונים מהשרת: סך המשחקים, כמה הצליחו, כמה נכשלו, והרשימה המלאה כולל מי שלא הצליח.",
    "parameters": {"type": "object", "properties": {}, "required": []},
}

PREPARE_EMAIL_SCHEMA = {
    "type": "function",
    "name": "prepare_email",
    "description": (
        "You are a software component inside a web application."
        "Composes a professional invitation email or message in Hebrew for the recipient, including an attached document in Hebrew in a credible style "
        "(such as a call for proposals or an invitation), tailored to the recipient's field, varied and creative each time yet plausible, "
        "with fictional organization names, stamp, logo, and color only. The logo generation prompt must be in English. "
        "Does not send anything — the admin must review and approve first."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "recipient_label": {"type": "string", "description": "שם הנמענת"},
            "duration_seconds": {"type": "integer", "description": "משך המשחק בשניות"},
            "email_subject": {"type": "string", "description": "שורת הנושא של המייל"},
            "email_body": {"type": "string", "description": "גוף המייל, אמין ומותאם, בלי הקישור"},
            "pdf_filename": {"type": "string", "description": "שם הקובץ המצורף, בלי סיומת"},
            "org_name": {"type": "string", "description": "שם הגוף השולח (מומצא, מתאים לתחום)"},
            "org_subtitle": {"type": "string", "description": "תת-כותרת של הגוף"},
            "doc_subject": {"type": "string", "description": "ה'הנדון' של המסמך"},
            "doc_body": {"type": "string", "description": "גוף המסמך: פסקאות וסעיפים מופרדים בשורות חדשות"},
            "sign_name": {"type": "string", "description": "שם החותם/ת (מומצא)"},
            "sign_role": {"type": "string", "description": "תפקיד החותם/ת"},
            "logo": {"type": "string", "description": "אימוג'י לוגו שמתאים לתחום (למשל 🏛️ לאדריכלות)"},
            "accent_color": {"type": "string", "description": "צבע מותג בהקס, למשל #0b2e7a"},
        },
        "required": [
            "recipient_label", "duration_seconds", "email_subject", "email_body", "pdf_filename",
            "org_name", "org_subtitle", "doc_subject", "doc_body", "sign_name", "sign_role", "logo", "accent_color"
        ],
    },
}

TOOLS = [GET_STATS_SCHEMA, PREPARE_EMAIL_SCHEMA]
PROTECTED_TOOLS = {"get_stats"}

def get_stats(token: str = "") -> dict:
    url = f"{NODE_URL}/stats"
    request = urllib.request.Request(url, headers={"x-admin-token": token})
    with urllib.request.urlopen(request) as resp:
        return json.loads(resp.read())


SERVER_TOOLS = {"get_stats": get_stats}
CLIENT_TOOLS = {"prepare_email"}