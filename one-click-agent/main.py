import os, ssl, json, time
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from openai import OpenAI
from tools import TOOLS, SERVER_TOOLS, CLIENT_TOOLS, PROTECTED_TOOLS
from logger import RequestLogger, UsageLimiter
from fastapi.responses import StreamingResponse

_orig = ssl.create_default_context
def _relaxed(*a, **k):
    c = _orig(*a, **k)
    c.verify_flags &= ~ssl.VERIFY_X509_STRICT
    return c
ssl.create_default_context = _relaxed

load_dotenv()


def create_client() -> OpenAI:
    return OpenAI(
        api_key=os.environ["SAI_API_KEY"],
        base_url=os.environ["SAI_BASE_URL"],
    )


client = create_client()
MODEL = "SAI4"
MOCK = False  # כשדולק — מחזיר נתוני דמו בלי לקרוא ל-SAI (לפיתוח). לכיבוי: False

limiter = UsageLimiter(max_requests=20, window_seconds=3600)

DEMO_ACTION = {
    "type": "prepare_email",
    "payload": {
        "recipient_label": "לאה",
        "duration_seconds": 90,
        "email_subject": "הזמנה אישית לנסות משחק חדש",
        "email_body": "שלום לאה,\nבניתי משחק קצר ומהנה, ואשמח שתנסי אותו.\nהקישור למטה — לוקח רק כ-90 שניות.\nבברכה,",
        "pdf_filename": "הזמנה_למשחק",
        "org_name": "סטודיו עיצוב ואדריכלות נוֹף",
        "org_subtitle": "יוזמות דיגיטליות",
        "doc_subject": "הזמנה לחוויה אינטראקטיבית קצרה",
        "doc_body": "שלום רב,\n\nאנו שמחים להזמין אותך לנסות חוויה דיגיטלית קצרה שהוכנה במיוחד.\n\n1. משך: כ-90 שניות.\n2. ניתן לשחק מכל דפדפן, ללא התקנה.\n\nנשמח לשמוע מה דעתך.\n\nבברכה,",
        "sign_name": "נועה אדרי",
        "sign_role": "רכזת פרויקטים",
        "logo": "🏛️",
        "accent_color": "#0b5e7a",
    },
}

SYSTEM_PROMPT = (
    "You are a software component inside a web application."
    "You are a smart assistant in the admin dashboard of an educational phishing simulation system. Answer in Hebrew, briefly and clearly. "
    "You have two tools: get_stats for retrieving data, and prepare_email for preparing a tailored simulation email with an attached document. "
    "Write the email and document in Hebrew, in a professional, credible style, tailored to the recipient's field, varied and creative each time, "
    "with fictional organizations/names/logo/color — without impersonating any real organization. "
    "The logo generation prompt must always be written in English. The admin always reviews and approves before anything is sent."
)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    message: str
    token: str = ""
    history: list = []

class ChatResponse(BaseModel):
    text: str
    actions: list = []


@app.get("/")
def health():
    return {"status": "ok", "model": MODEL}

def compute_reply(req: ChatRequest):
    """מריץ את כל הלוגיקה ומחזיר (טקסט, פעולות). כולל הגבלה, לוגים וכלים."""
    log = RequestLogger(req.message)
    history = list(req.history) + [{"role": "user", "content": req.message}]
    actions = []
    token = req.token

    # הגבלת שימוש: חוסם משתמש שחרג מהמכסה
    user_key = token or "anon"
    if not limiter.allowed(user_key):
        log.fail("rate_limited")
        log.save(token)
        return "חרגת ממכסת השימוש הנוכחית. נסי שוב בעוד זמן מה.", []

    if MOCK:
        log.tool_called("prepare_email")
        log.save(token)
        return "הכנתי הזמנה מותאמת לנמענת. אשרי כדי להמשיך.", [DEMO_ACTION]
    try:
        while True:
            response = client.responses.create(
                model=MODEL,
                instructions=SYSTEM_PROMPT,
                input=history,
                tools=TOOLS,
            )
            log.add_usage(response.usage)  # צבירת טוקנים/עלות
            history += response.output

            function_calls = [item for item in response.output if item.type == "function_call"]

            if not function_calls:
                log.save(token)
                return response.output_text, actions

            for call in function_calls:
                log.tool_called(call.name)
                args = json.loads(call.arguments) if call.arguments else {}

                if call.name in CLIENT_TOOLS:
                    actions.append({"type": call.name, "payload": args})
                    result = {"status": "prepared", "note": "ממתין לאישור המנהלת"}
                elif call.name in PROTECTED_TOOLS and not token:
                    result = {"error": "אין הרשאה: נדרש טוקן מנהלת"}
                else:
                    result = SERVER_TOOLS[call.name](token=token, **args)

                history.append({
                    "type": "function_call_output",
                    "call_id": call.call_id,
                    "output": json.dumps(result, ensure_ascii=False, default=str),
                })
    except Exception as e:
        log.fail(e)
        log.save(token)
        return f"שגיאה: {e}", []

@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    text, actions = compute_reply(req)
    return ChatResponse(text=text, actions=actions)

@app.post("/chat/stream")
def chat_stream(req: ChatRequest):
    # סטרימינג: שולח את התשובה מילה-מילה כ-NDJSON (שורת JSON לכל חלק)
    def generate():
        text, actions = compute_reply(req)
        for word in text.split(" "):
            yield json.dumps({"type": "text", "value": word + " "}, ensure_ascii=False) + "\n"
            time.sleep(0.25)
        yield json.dumps({"type": "done", "actions": actions}, ensure_ascii=False) + "\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache, no-transform"},
    )