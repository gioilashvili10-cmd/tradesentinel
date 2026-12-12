# უსაფრთხოების განთავსების სია

ეს არის ოპერაციული შემოწმება და არა იმის მტკიცება, რომ გარე პარამეტრები უკვე ჩართულია.

## რელიზამდე

- [ ] `npm run test:security`, lint, typecheck და production build წარმატებით დასრულდა.
- [ ] Supabase migration-ები staging პროექტში გამოყენებულია და RLS/trigger-ები ორი განსხვავებული მომხმარებლის სესიით შემოწმებულია.
- [ ] მონაცემთა ბაზის სარეზერვო ასლი არსებობს და აღდგენა ცალკე გარემოში გამოცდილია.
- [ ] Production იყენებს HTTPS-ს; HSTS-ის `includeSubDomains` თავსებადია დომენის ყველა ქვედომენთან.
- [ ] საიდუმლო მნიშვნელობები ინახება hosting/Supabase secret manager-ში; `.env` ფაილები Git-ში არ არის.
- [ ] `VITE_` ცვლადებში მხოლოდ საჯარო კონფიგურაციაა; service-role, Paddle API/webhook და სხვა კერძო გასაღებები მხოლოდ server-side გარემოშია.
- [ ] Paddle webhook URL, signature validation და live/sandbox გარემოები ცალკე არის შემოწმებული.
- [ ] Storage `avatars` bucket private-ია, მფლობელის პოლიტიკები მოქმედებს და MIME/file-size შეზღუდვები პროვაიდერის კონფიგურაციაში დადასტურებულია.
- [ ] Authentication-ში email confirmation, password policy, provider rate limits, redirect URL allowlist და session revoke პარამეტრები შემოწმებულია.
- [ ] MFA/step-up მოთხოვნა ადმინისტრატორებისთვის შეფასებულია და რეალურად ჩართულია მხოლოდ პროვაიდერის მხარდაჭერით.
- [ ] GitHub-ში ჩართულია secret scanning, push protection, dependency graph/security updates და branch protection; workflow permissions მინიმალურია.
- [ ] CSP ჯერ report-only რეჟიმშია გამოცდილი რეალურ deployment-ში ყველა სანდო script/connect/frame წყაროს დადგენის შემდეგ.
- [ ] აპლიკაციის, Supabase, Paddle და hosting ლოგებს ჰყავს პასუხისმგებელი მიმომხილველი; ალერტების მიმღები რეალურად არის დაყენებული.

## განთავსების შემდეგ

- [ ] ცალკე ანგარიშებით დადასტურებულია, რომ ვაჭრობა, ანგარიშები, ჩანაწერები და ფაილები მომხმარებლებს შორის იზოლირებულია.
- [ ] არასწორი webhook უარყოფილია, ხოლო DB დროებითი ჩავარდნა provider-ის ხელახალ ცდას იწვევს.
- [ ] Response security headers შემოწმებულია production დომენზე, მათ შორის 500 პასუხზე.
- [ ] CI-ის ტესტები შესრულდა ზუსტად იმ commit-ზე, რომელიც განთავსდა.
- [ ] აღდგენის პროცედურა და კონტაქტები ხელმისაწვდომია ინციდენტის მორიგე პირისთვის.
