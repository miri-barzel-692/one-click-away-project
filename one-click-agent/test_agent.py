"""
בדיקות לרכיבי ה-AI. הרצה:  python test_agent.py
בודק את שני הכלים החכמים (get_stats, prepare_email) ואת מנגנון הלוגים.
"""
import os

# ערכי דמה כדי שאפשר לייבא את main בלי מפתח אמיתי
os.environ.setdefault("SAI_API_KEY", "test-key")
os.environ.setdefault("SAI_BASE_URL", "http://localhost:1")
os.environ.setdefault("NODE_URL", "http://localhost:3000/api")

from tools import TOOLS, SERVER_TOOLS, CLIENT_TOOLS, PROTECTED_TOOLS, PREPARE_EMAIL_SCHEMA
from logger import RequestLogger, UsageLimiter
import main

passed = 0


def check(name, condition):
    global passed
    assert condition, f"❌ נכשל: {name}"
    passed += 1
    print(f"✅ {name}")


# ---- 1. שני הכלים החכמים מוגדרים ----
tool_names = [t["name"] for t in TOOLS]
check("קיימים שני כלים: get_stats ו-prepare_email",
      "get_stats" in tool_names and "prepare_email" in tool_names)
check("get_stats הוא כלי שרת (קורא ל-C#/Node)", "get_stats" in SERVER_TOOLS)
check("prepare_email הוא כלי צד-לקוח", "prepare_email" in CLIENT_TOOLS)
check("get_stats מוגן בהרשאה", "get_stats" in PROTECTED_TOOLS)

# ---- 2. הסכמה של prepare_email מדויקת ----
required = PREPARE_EMAIL_SCHEMA["parameters"]["required"]
for field in ["recipient_label", "doc_body", "org_name", "accent_color"]:
    check(f"סכמת prepare_email דורשת את השדה '{field}'", field in required)

# ---- 3. compute_reply במצב MOCK מחזיר טקסט + פעולת prepare_email ----
from main import ChatRequest, compute_reply
text, actions = compute_reply(ChatRequest(message="תכיני הזמנה", token="x"))
check("compute_reply מחזיר טקסט", isinstance(text, str) and len(text) > 0)
check("compute_reply מחזיר פעולת prepare_email",
      len(actions) == 1 and actions[0]["type"] == "prepare_email")

# ---- 4. מנגנון הגבלת השימוש ----
limiter = UsageLimiter(max_requests=3, window_seconds=3600)
results = [limiter.allowed("user1") for _ in range(4)]
check("המגביל מאשר עד 3 ואז חוסם", results == [True, True, True, False])
check("משתמש אחר לא מושפע", limiter.allowed("user2") is True)

# ---- 5. חישוב העלות בלוגר ----
class FakeUsage:
    input_tokens = 1000
    output_tokens = 2000

log = RequestLogger("בדיקה")
log.add_usage(FakeUsage())
# 1000/1000*0.0005 + 2000/1000*0.0015 = 0.0005 + 0.003 = 0.0035
check("חישוב העלות נכון", log.cost_usd == 0.0035)
check("הלוגר סופר טוקנים", log.input_tokens == 1000 and log.output_tokens == 2000)

print(f"\n🎉 כל {passed} הבדיקות עברו בהצלחה!")