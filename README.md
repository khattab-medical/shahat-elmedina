# شحات المدينة — Shahat El-Medina

لعبة مدينة ثلاثية الأبعاد أونلاين في المتصفح: تمشي في الشارع، تطلب من الناس، تجمع العملات، تتبادل الهدايا، وتتفرج على لاعبين تانيين.

## العنوان الأساسي (Primary)

https://khattab-medical.github.io/shahat-elmedina/

## عنوان المرآة (Mirror)

https://shahat-elmedina.netlify.app — نفس البناء، للاحتياط فقط. اللينكات اللي تتوزع على اللاعبين تبقى على العنوان الأساسي.

## النشر (Deploy)

    ./deploy-github.sh              # الأساسي: GitHub Pages (repo khattab-medical/shahat-elmedina)
    ./deploy-netlify.sh ~/.netlify-token shahat-elmedina   # المرآة

كل سكربت بياخد التوكن من ملف، ومش بيطبعه أبدًا.

## الملفات

- `index.html` / `style.css` — الواجهة العربية (RTL) وشاشات اللعبة.
- `game.js` — منطق اللعبة والاقتصاد والمهام والهدايا والتفرج.
- `net.js` — الغرفة الحية فوق MQTT (`wss://broker.emqx.io:8084/mqtt`)، حضور اللاعبين، والهدايا.
- `renderer3d.js` — العرض ثلاثي الأبعاد (three.js) بمجسمات Kenney.
- `sw.js` + `manifest.webmanifest` — التثبيت على الموبايل واللعب من غير نت بعد أول تحميل.
- `deploy/` — مجلد النشر (نفس الملفات اللي بتترفع).
- `test/` — اختبارات عميلين حقيقيين (تفرج، هدايا، حضور، PWA، من غير WebGL).

## الترخيص

المجسمات CC0 من Kenney، والمكتبات three.js و mqtt.js بترخيص MIT. التفاصيل في `LICENSE-ART.md`.
