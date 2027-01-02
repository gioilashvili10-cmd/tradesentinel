import { syncedSet } from "./storage";
import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Interface language: English, Georgian, Russian. The English text is the key, so a string that has no translation yet
 * simply stays in English. Kept on this device.
 */
export type Lang = "en" | "ka" | "ru";
export const LANGS: { id: Lang; name: string; native: string }[] = [
  { id: "ka", name: "Georgian", native: "ქართული" },
  { id: "ru", name: "Russian", native: "Русский" },
  { id: "en", name: "English", native: "English" },
];

const KEY = "essence:lang";
const listeners = new Set<() => void>();
let current: Lang = "en";
try {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  if (v === "ka" || v === "ru" || v === "en") current = v;
} catch { /* storage blocked */ }

export function setLang(l: Lang) {
  current = l;
  try { syncedSet(KEY, l); } catch { /* storage blocked */ }
  try { document.documentElement.lang = l; } catch { /* no document */ }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

const D: Record<string, { ka: string; ru: string }> = {
  // navigation
  "Dashboard": { ka: "დაფა", ru: "Панель" },
  "Log Trade": { ka: "ტრეიდის ჩაწერა", ru: "Записать сделку" },
  "Calendar": { ka: "კალენდარი", ru: "Календарь" },
  "News": { ka: "სიახლეები", ru: "Новости" },
  "Statistics": { ka: "სტატისტიკა", ru: "Статистика" },
  "Backtest": { ka: "ბექტესტი", ru: "Бэктест" },
  "Discipline": { ka: "დისციპლინა", ru: "Дисциплина" },
  "Reviews": { ka: "მიმოხილვები", ru: "Обзоры" },
  "Whiteboard": { ka: "დაფა (Whiteboard)", ru: "Доска" },
  "Links": { ka: "ლინკები", ru: "Ссылки" },
  "Galaxy": { ka: "გალაქტიკა", ru: "Галактика" },
  "Admin": { ka: "ადმინი", ru: "Админ" },
  // settings
  "Settings": { ka: "პარამეტრები", ru: "Настройки" },
  "Manage your profile and subscription. Changes sync everywhere instantly.": { ka: "მართე შენი პროფილი და გამოწერა. ცვლილებები მყისვე სინქრონდება ყველგან.", ru: "Управляйте профилем и подпиской. Изменения сразу синхронизируются везде." },
  "profile": { ka: "პროფილი", ru: "профиль" },
  "appearance": { ka: "იერსახე", ru: "оформление" },
  "archives": { ka: "არქივები", ru: "архивы" },
  "billing": { ka: "გადახდები", ru: "оплата" },
  "Profile": { ka: "პროფილი", ru: "Профиль" },
  "Profile photo": { ka: "პროფილის ფოტო", ru: "Фото профиля" },
  "PNG, JPG, WEBP or GIF. Max 4 MB.": { ka: "PNG, JPG, WEBP ან GIF. მაქს. 4 MB.", ru: "PNG, JPG, WEBP или GIF. Макс. 4 МБ." },
  "Replace photo": { ka: "ფოტოს შეცვლა", ru: "Заменить фото" },
  "Upload photo": { ka: "ფოტოს ატვირთვა", ru: "Загрузить фото" },
  "Remove photo": { ka: "ფოტოს წაშლა", ru: "Удалить фото" },
  "Username": { ka: "სახელი", ru: "Имя пользователя" },
  "Shown in the sidebar, header, and shared trade cards.": { ka: "ჩანს გვერდით პანელში, ზედა ზოლში და გაზიარებულ ტრეიდის ბარათებზე.", ru: "Отображается в боковой панели, шапке и в общих карточках сделок." },
  "Your display name": { ka: "შენი სახელი", ru: "Ваше имя" },
  "Save username": { ka: "სახელის შენახვა", ru: "Сохранить имя" },
  "Saving…": { ka: "ინახება…", ru: "Сохранение…" },
  "Email": { ka: "ელფოსტა", ru: "Эл. почта" },
  "Your sign-in email. Contact support to change.": { ka: "შესვლის ელფოსტა. შესაცვლელად მიწერე მხარდაჭერას.", ru: "Почта для входа. Чтобы изменить, напишите в поддержку." },
  "Language": { ka: "ენა", ru: "Язык" },
  "Choose the language of the interface. Some parts are still being translated and stay in English for now.": { ka: "აირჩიე ინტერფეისის ენა. ზოგი ნაწილი ჯერ მთარგმნელობაშია და დროებით ინგლისურად რჩება.", ru: "Выберите язык интерфейса. Некоторые разделы ещё переводятся и пока остаются на английском." },
  "Username saved.": { ka: "სახელი შენახულია.", ru: "Имя сохранено." },
  "This is your Realm username.": { ka: "ეს შენი Realm-ის username-ია.", ru: "Это ваше имя пользователя в Realm." },
  "Change it in Settings": { ka: "შეცვალე პარამეტრებში", ru: "Изменить в настройках" },
  "This username is taken": { ka: "ეს სახელი უკვე დაკავებულია", ru: "Это имя уже занято" },
  "Username is available": { ka: "სახელი თავისუფალია", ru: "Имя свободно" },
  "Checking…": { ka: "მოწმდება…", ru: "Проверка…" },
  "Add link": { ka: "ლინკის დამატება", ru: "Добавить ссылку" },
  "Custom link": { ka: "სხვა ლინკი", ru: "Своя ссылка" },
  "Search platforms…": { ka: "მოძებნე პლატფორმა…", ru: "Поиск платформы…" },
  "Your username or the full address": { ka: "შენი username ან სრული მისამართი", ru: "Ваш ник или полный адрес" },
  "Not in the list? Add it as a custom link.": { ka: "სიაში არ არის? დაამატე როგორც სხვა ლინკი.", ru: "Нет в списке? Добавьте как свою ссылку." },
};

export function tr(en: string, l: Lang = current): string {
  if (l === "en") return en;
  return D[en]?.[l] ?? en;
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, () => current, () => "en" as Lang);
  useEffect(() => { try { document.documentElement.lang = lang; } catch { /* no document */ } }, [lang]);
  const t = useCallback((en: string) => tr(en, lang), [lang]);
  return { lang, setLang, t };
}
