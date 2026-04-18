# Khatmati App

واجهة عربية لإدارة ختمات القرآن مع:

- تسجيل دخول وحسابات مستخدمين
- إنشاء ختمات عامة أو خاصة
- دخول اختياري كضيف داخل الروابط الخاصة
- تبديل بين المظهر الفاتح والداكن
- الترجمة إلى لغات متعددة من الواجهة
- تسجيل دخول عبر Google وFacebook والهاتف
- 30 جزءاً لكل ختمة
- قارئ لكل جزء مع جلب النص من Quran API
- تأكيدين قبل اعتماد قراءة الجزء
- إحصائيات للختمات والأجزاء المنجزة

## التشغيل

```powershell
python app.py
```

ثم افتح:

```text
http://127.0.0.1:8000
```

## ملاحظات

- يتم حفظ المستخدمين والختمات داخل قاعدة `sqlite` في `data/khatma.sqlite3`.
- ملفات الأجزاء الثلاثين موجودة مسبقاً داخل `data/juz_cache/` لعمل القارئ مباشرة.
- إذا حُذفت ملفات الكاش لاحقاً، سيحاول الخادم إعادة جلبها من Quran API تلقائياً.
- ترجمة الواجهة تعتمد على مترجم Google داخل المتصفح لعرض لغات متعددة بسرعة.
- تسجيل الدخول برقم الهاتف يعمل محلياً في وضع `demo` ويعرض رمز اختبار.
- تسجيل الدخول عبر Twilio يدعم `SMS` و`WhatsApp` من نفس الواجهة.
- لربط مزودات حقيقية عند النشر، عرّف المتغيرات التالية قبل التشغيل:

```powershell
$env:APP_BASE_URL='http://127.0.0.1:8000'
$env:GOOGLE_CLIENT_ID='your-google-client-id'
$env:GOOGLE_CLIENT_SECRET='your-google-client-secret'
$env:FACEBOOK_APP_ID='your-facebook-app-id'
$env:FACEBOOK_APP_SECRET='your-facebook-app-secret'
$env:TWILIO_ACCOUNT_SID='your-twilio-account-sid'
$env:TWILIO_AUTH_TOKEN='your-twilio-auth-token'
$env:TWILIO_VERIFY_SERVICE_SID='your-verify-service-sid'
python app.py
```
