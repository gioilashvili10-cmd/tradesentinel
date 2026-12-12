# ESSENCE უსაფრთხოების აუდიტი

**თარიღი:** 2026-12-13
**სტატუსი:** წყაროსა და მიგრაციების აუდიტი; გარე გარემოს შემოწმება შეზღუდულია. ეს არ არის ASVS სერტიფიცირება ან აქტიური შეღწევადობის ტესტი.

## ფარგლები და მეთოდი

შემოწმდა React 19/TypeScript/TanStack Start/Vite აპლიკაციის auth, server functions, Supabase RLS და migration-ები, storage, admin, Paddle webhook/billing, market-data fetch-ები, local cache/cloud sync, response headers, გარემოს ცვლადების სახელები, Git history-ის უსაფრთხო მინიშნებები, build/test კონფიგურაცია.

Threat model: დაუდასტურებელი ინტერნეტ მომხმარებელი; ავთენტიფიცირებული მავნე მომხმარებელი, რომელიც სხვა მომხმარებლის ID-ს ცვლის; კომპრომეტირებული ბრაუზერის სესია; მესამე მხარის webhook/feed; CI/GitHub ან deployment secret-ის გაჟონვა; ადმინისტრატორის ანგარიშის ბოროტად გამოყენება.

OWASP Top 10:2025 და ASVS 5.0.0 გამოყენებულია როგორც მიმოხილვის ჩარჩო. სრული მოთხოვნების მატრიცა, დამოუკიდებელი ტესტირება ან შესაბამისობის სერტიფიკატი არ ჩატარებულა.

## დადასტურებული კონტროლები

- Supabase browser client იყენებს publishable key-ს; service-role client ცალკე server-only მოდულშია.
- Server function middleware Bearer access token-ს `getClaims`-ით ამოწმებს; მონაცემთა RLS პოლიტიკები ძირითადად `auth.uid() = user_id`-ზეა დაფუძნებული.
- Admin server functions auth middleware-სა და ბაზაში შენახულ `admin` როლს ამოწმებს. Billing ველებს `protect_profile_billing` trigger იცავს; privileged `SECURITY DEFINER` ფუნქციების გრანტები შეზღუდულია.
- Avatar bucket-ის წაკითხვის migration-მა ძველი authenticated-wide policy წაშალა და owner-folder policy დაამატა.
- Paddle webhook Paddle signature SDK-ით მოწმდება; server-side checkout იყენებს middleware-ის მომხმარებლის ID-ს.
- News feed-ები ფიქსირებულ host-ებზე მიდის; Yahoo symbol ვალიდირდება და URL-encode-დება; Databento იყენებს ფიქსირებულ endpoint-ს. ზოგადი arbitrary URL fetcher არ გამოვლენილა.
- Trade P&L journal-ში მომხმარებლის მიერ შეყვანილი მნიშვნელობებია; აპი broker execution system-ს არ წარმოადგენს.

## Findings

### SEC-01 — trade/account cross-user კავშირი DB დონეზე არ იყო შეზღუდული

**Severity:** საშუალო · **სტატუსი:** migration დამატებულია, production-ზე არ გაშვებულა.
**მტკიცებულება:** `trades` RLS ამოწმებდა `trades.user_id`-ს, ხოლო FK მხოლოდ `accounts.id`-ს უკავშირდებოდა. ერთ მომხმარებელს შეეძლო საკუთარ trade-ში სხვა account-ის ID ჩაეწერა.
**რისკი:** cross-tenant reference და ანგარიშის მონაცემთა მთლიანობის დარღვევა.
**გამოსწორება:** ახალი Supabase migration trigger-ით ამოწმებს, რომ `account_id`-ის account იმავე `user_id`-ს ეკუთვნის. ჯერ staging-ზე გამოიყენეთ და ორი მომხმარებლით სცადეთ. Migration ამ აუდიტში არ გაშვებულა.

### SEC-02 — avatar signed URL-ები ერთ წელს მოქმედებდა

**Severity:** საშუალო · **სტატუსი:** გამოსწორებულია კოდში.
**მტკიცებულება:** `AvatarUploader`, `UserMenu` და Settings ქმნიდნენ 365-დღიან signed URL-ს private avatar-ებისთვის.
**რისკი:** თუ URL ლოგში ან ბრაუზერის ისტორიაში მოხვდებოდა, გაზიარებული ბმული ხანგრძლივად იმუშავებდა.
**გამოსწორება:** მოქმედების ვადა ერთ საათამდე შემცირდა. URL-ის მიმღები ვადის გასვლამდე მაინც შეძლებს წვდომას; გამოყენების ლოგების შემოწმება deployment-ის მხარეს დარჩა.

### SEC-03 — upload-ის MIME და extension browser-ის მონაცემს ეყრდნობოდა

**Severity:** საშუალო · **სტატუსი:** browser-side კონტროლი გამკაცრდა; server-side შეზღუდვა დასადასტურებელია.
**მტკიცებულება:** avatar და chart upload ამოწმებდა მხოლოდ `file.type.startsWith("image/")`; avatar extension მომხმარებლის filename-დან მოდიოდა.
**რისკი:** SVG/შეცდომით მონიშნული ფაილი ან არასწორი extension.
**გამოსწორება:** ახლა დაშვებულია JPEG/PNG/WebP/GIF, მოწმდება პირველი bytes-ის ხელმოწერა და ზომა; avatar extension MIME-დან მიიღება. Chart image canvas-ით JPEG-ად გარდაიქმნება. Direct Storage API მოთხოვნა client validation-ს გვერდს უვლის; bucket-ის `allowed_mime_types`/size პარამეტრები რეალურ Supabase პროექტში ცალკე გადაამოწმეთ.

### SEC-04 — საჯარო webhook body-ს ზომა შეზღუდული არ ჰქონდა და DB ჩავარდნა წარმატებად ითვლებოდა

**Severity:** საშუალო · **სტატუსი:** გამოსწორებულია კოდში.
**მტკიცებულება:** webhook იყენებდა `request.text()`-ს ზომის ზღვრის გარეშე; subscription/profile write-ების error-ები იგნორირდებოდა, ხოლო route უმეტეს შეცდომას 400-ით პასუხობდა.
**რისკი:** დიდი body-ით მეხსიერების ზედმეტი ხარჯვა; DB დროებითი ჩავარდნისას provider-ს retry არ ეძლეოდა.
**გამოსწორება:** raw body 1 MiB-ზეა შეზღუდული, signature/UUID ვალიდირდება, DB შედეგები მოწმდება; persistence failure 500-ს აბრუნებს retry-სთვის, invalid request კი 400-ს. Production provider-თან დადებითი/უარყოფითი signature ტესტები ჯერ საჭიროა.

### SEC-05 — cloud read-ები PostgREST-ის default row cap-ს სცდებოდა და ნაწილობრივ ცარიელ cache-ს წერდა

**Severity:** საშუალო · **სტატუსი:** გამოსწორებულია კოდში.
**მტკიცებულება:** accounts/trades/image flags სრული `.select()`-ით და pagination-ის გარეშე იტვირთებოდა; pull error-ის შემდეგ `data ?? []` შეიძლებოდა cache-ში ჩაეწერა.
**რისკი:** 1000 ჩანაწერის შემდეგ არასრული ჟურნალი ან ქსელის შეცდომისას ადგილობრივი cache-ის დაკარგვა.
**გამოსწორება:** ID-ით დალაგებული 1000-ჩანაწერიანი გვერდები გამოიყენება; გვერდის შეცდომა cache-ის ჩანაცვლებას აჩერებს.

### SEC-06 — account sync წაშლას აგრძელებდა trade detach-ის ჩავარდნის შემდეგ

**Severity:** დაბალი/საშუალო · **სტატუსი:** გამოსწორებულია კოდში.
**მტკიცებულება:** `pushAccounts()` detach შეცდომას მხოლოდ log-ში წერდა და account-ს მაინც შლიდა; sync snapshot-იც წინასწარ იცვლებოდა.
**რისკი:** cloud state და retry snapshot ერთმანეთს სცდებოდა. უკვე არსებული FK არის `ON DELETE SET NULL`, ამიტომ დადასტურებული trade cascade-წაშლა არ იყო.
**გამოსწორება:** detach ან upsert/delete error-ზე sync ჩერდება; account deletion user filter-ით სრულდება; snapshot მხოლოდ წარმატების შემდეგ იცვლება. `deleteAccount()` ჯერ trades-ს აგზავნის, მერე accounts-ს.

### SEC-07 — outer server error path baseline headers-ს არ ამატებდა

**Severity:** დაბალი · **სტატუსი:** გამოსწორებულია კოდში.
**მტკიცებულება:** `src/server.ts`-ის catch ბრუნებდა 500 HTML პასუხს `withSecurityHeaders()`-ის გარეშე.
**გამოსწორება:** fallback 500 პასუხსაც იგივე baseline headers ედება.

### SEC-08 — `.env` ფაილები Git-ში იყო თვალყურისდევნებადი

**Severity:** დაბალი (შემოწმებული მნიშვნელობები საჯარო კონფიგურაცია იყო) · **სტატუსი:** Git index-იდან ამოღებულია; ignore წესებიც დამატებულია.
**მტკიცებულება:** `.env`, `.env.development`, `.env.production` Git-ში თვალყურისდევნებადი იყო. მათში Supabase URL/publishable key და Paddle-ის browser client token აღმოჩნდა; ეს საჯარო კონფიგურაციაა. ნამდვილი secret მნიშვნელობები ტერმინალში არ გამოტანილა. Git history-ის redacted scan-ში დადასტურებული private credential არ აღმოჩნდა; სპეციალური Gitleaks ხელსაწყო მიუწვდომელი იყო, ამიტომ ეს სრული secret scan-ის გარანტია არ არის.
**გამოსწორება:** `.env*` ignore წესები და placeholder-ებიანი `.env.example` დაემატა; `.env`, `.env.development`, `.env.production` Git index-იდან ამოღებულია, ადგილობრივი ასლები ადგილზეა. ისტორიის გადაწერა საჭირო არ არის, რადგან private credential-ის გაჟონვა არ დადასტურდა.

### SEC-09 — desktop external-window handler პროტოკოლს არ ზღუდავდა

**Severity:** საშუალო · **სტატუსი:** გამოსწორებულია და helper-ით ტესტირებულია.
**მტკიცებულება:** `electron/main.cjs` გარე `window.open()` URL-ს `target.host !== current.host` პირობით სისტემურ ბრაუზერში აგზავნიდა; `javascript:`, `data:` ან `file:` URL-ებისთვის host ცარიელია და scheme არ მოწმდებოდა.
**რისკი:** არასაიმედო URL-ს შეიძლება OS protocol handler გადაეცა; top-level navigation-საც არ ჰქონდა არაჰტტპ scheme-ის შემზღუდავი კონტროლი.
**გამოსწორება:** `electron/navigation-policy.cjs` `window.open()`-ისთვის უშვებს იმავე origin-ს, ხოლო external გზაზე მხოლოდ HTTP(S)/mailto-ს; username/password URL-ები და სხვა scheme-ები უარყოფილია. Top-level navigation მხოლოდ HTTP(S)-ს ტოვებს შიგნით, mailto-ს system handler-ს გადასცემს და დანარჩენს ბლოკავს. OAuth HTTPS redirect-ები დაშვებულია.

## დარჩენილი რისკები და unknown-ები

- Supabase provider-ის password policy, auth rate limits, MFA, session revocation, redirect allowlist და production RLS რეალურ კონფიგურაციაში არ შემოწმებულა.
- Session/local auth cache `localStorage`-ში ინახება; XSS-ის შემთხვევაში JS-accessible bearer token შეიძლება მოიპარონ. CSP არ არის enforce რეჟიმში, რადგან inline style/script და Lovable preview რეალურ browser-ში უნდა შემოწმდეს.
- Server-side app rate limiting არ ჩანს. Provider/CDN კონტროლები გარედან ვერ დადასტურდა.
- Admin sensitive action step-up/MFA და აუდიტის ცალკე trail დადასტურებული არ არის.
- Storage bucket-ის private რეჟიმი და MIME/ზომის provider enforcement კოდიდან სრულად ვერ მტკიცდება.
- Trade `returned`, risk და სხვა analytics ველები client-იდან მოდის და server-ზე execution-ის მიხედვით თავიდან არ ითვლება. მომხმარებელს შეუძლია საკუთარი journal metric შეცვალოს; ეს მესამე პირის broker ჩანაწერს არ ცვლის.
- Security headers ყველა ჩვეულებრივ პასუხზე ედება, მაგრამ frame/CSP/cache პოლიტიკა hosting/CDN პასუხებზე ცალკე უნდა შემოწმდეს. CSP-ის არარსებობა ცნობილი შეზღუდვაა.
- RLS migration-ები წაკითხულია, მაგრამ cross-user API/Storage ტესტები live/staging Supabase-ზე არ შესრულებულა.
- GitHub repo settings, secret scanning/push protection, branch protection, provider logs, alert delivery, backup და restore პარამეტრები ამ გარემოში არ შემოწმებულა.
- `npm audit --omit=dev` Zod 4.6.7 განახლების შემდეგ აბრუნებს 0 vulnerability-ს.
- სრული `npm audit`-ის ბოლო შემოწმებაში დარჩა 16 advisory: 15 Moderate და 1 High, Critical აღარ არის. High არის მხოლოდ dev/build tree-ში არსებული `tar@7.5.24`, რომელსაც იყენებს electron-builder 26.18.0 (`^7.5.7`); advisory patched range-ს ამ dependency major-ის გარეთ მოითხოვს, ხოლო dry-run-მა tar-ის განახლება არ გადაჭრა. `brace-expansion` High გამოსწორდა scoped override-ით `1.1.21`-ზე. npm dry-run-ის downgrade გეგმა (Drizzle Kit 0.18.1 და electron-builder 25.1.0) არ გამოყენებულა.
- მიზნობრივად განახლდა Zod 4.6.7, Electron 45.7.0 და electron-builder 26.18.0; Critical tar advisory და Electron runtime High findings გაქრა. electron-builder tree-ში Moderate advisories რჩება.
- `npm run lint` ჩავარდა repository-wide Prettier/CRLF შეუსაბამობებზე (54,575 error; 40 warning), მათ შორის არსებულ ფაილებზე. ხაზდაბოლოებები ავტომატურად არ გადაფორმატებულა.
- `npx tsc --noEmit`-მა აჩვენა 8 არსებული type error `src/components/settings/BackgroundMediaSection.tsx` და `src/lib/app-background.ts`-ში (sync/quality state narrowing); Zod-ის განახლებას არ ეხება.
- Windows desktop package build გაჩერდა package-ის შექმნამდე: `package.json`-ში `version` ველი არ არსებობს. release version-ის მფლობელთან შეთანხმების გარეშე ეს მნიშვნელობა არ გამოგონილა; desktop release შეფერხებულია, ვებ აპის build-ს კი ეს არ უშლის ხელს.

## შემოწმებები

- უსაფრთხოების კონტროლის Node built-in ტესტები დამატებულია `tests/security/`-ში და `npm run test:security`-ით სრულდება; ისინი helper-ის ნამდვილ MIME/signature ქცევას და source/migration contract-ებს ამოწმებს.
- `npm run test:security`: წარმატებით, 14/14. ეს helper behavior და source/migration contract-ებია; სრულ integration/security test suite-ს არ უდრის.
- `npm run build`: წარმატებით, Electron 45/Zod 4 dependency განახლებების შემდეგ.
- Live database migration, Supabase RLS integration test, production HTTP header probe, Paddle webhook end-to-end და browser/mobile regression არ ჩატარებულა.
- Git history სკანმა გამოიტანა მხოლოდ გასაღების სახელები/ფაილის მეტამონაცემები და მნიშვნელობები არ ბეჭდებოდა. შემოწმებულ tracked env history-ში private credential არ დადასტურდა; scanner-ის false positive-ები და სხვა private refs-ის არარსებობა გარე tooling-ით ხელახლა გადაამოწმეთ.
