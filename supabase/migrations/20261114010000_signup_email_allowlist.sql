-- Sign-up is only open to real mailboxes: mainstream providers (Gmail, Outlook, iCloud, Yahoo, Proton, ...), school/government
-- domains, or Google sign-in. Throw-away services (temp-mail.org & co.) rotate hundreds of fresh domains, so a block-list alone can
-- never keep up: this allow-list is what actually closes the hole. Applies to e-mail+password sign-ups only - Google/Apple sign-in
-- is already verified by the provider and keeps working with any address (e.g. a company Google Workspace).
-- Allow another domain any time:  insert into public.allowed_email_domains values ('example.com');

create table if not exists public.allowed_email_domains (
  domain text primary key check (domain = lower(domain))
);
alter table public.allowed_email_domains enable row level security;
-- no policies on purpose: only the SECURITY DEFINER function below (and the service role) read it

insert into public.allowed_email_domains (domain) values
  ('126.com'),
  ('163.com'),
  ('abv.bg'),
  ('alice.it'),
  ('aol.co.uk'),
  ('aol.com'),
  ('att.net'),
  ('bell.net'),
  ('bellsouth.net'),
  ('bigmir.net'),
  ('bk.ru'),
  ('bluewin.ch'),
  ('bol.com.br'),
  ('btinternet.com'),
  ('centrum.cz'),
  ('charter.net'),
  ('comcast.net'),
  ('cox.net'),
  ('daum.net'),
  ('earthlink.net'),
  ('email.com'),
  ('email.ua'),
  ('fastmail.com'),
  ('fastmail.fm'),
  ('free.fr'),
  ('freenet.de'),
  ('globo.com'),
  ('gmail.com'),
  ('gmx.at'),
  ('gmx.ch'),
  ('gmx.com'),
  ('gmx.de'),
  ('gmx.net'),
  ('googlemail.com'),
  ('hanmail.net'),
  ('hey.com'),
  ('hotmail.co.uk'),
  ('hotmail.com'),
  ('hotmail.com.br'),
  ('hotmail.com.tr'),
  ('hotmail.de'),
  ('hotmail.es'),
  ('hotmail.fr'),
  ('hotmail.it'),
  ('i.ua'),
  ('icloud.com'),
  ('ig.com.br'),
  ('inbox.lv'),
  ('inbox.ru'),
  ('interia.pl'),
  ('internet.ru'),
  ('kakao.com'),
  ('laposte.net'),
  ('libero.it'),
  ('list.ru'),
  ('live.ca'),
  ('live.co.uk'),
  ('live.com'),
  ('live.com.au'),
  ('live.de'),
  ('live.fr'),
  ('live.it'),
  ('live.nl'),
  ('mac.com'),
  ('mail.bg'),
  ('mail.com'),
  ('mail.ge'),
  ('mail.kz'),
  ('mail.ru'),
  ('me.com'),
  ('meta.ua'),
  ('msn.com'),
  ('mynet.com'),
  ('naver.com'),
  ('ntlworld.com'),
  ('o2.pl'),
  ('onet.pl'),
  ('optonline.net'),
  ('orange.fr'),
  ('outlook.com'),
  ('outlook.com.br'),
  ('outlook.de'),
  ('outlook.es'),
  ('outlook.fr'),
  ('outlook.it'),
  ('outlook.jp'),
  ('outlook.sa'),
  ('passport.com'),
  ('pm.me'),
  ('proton.me'),
  ('protonmail.ch'),
  ('protonmail.com'),
  ('qq.com'),
  ('rambler.ru'),
  ('rediffmail.com'),
  ('rocketmail.com'),
  ('rogers.com'),
  ('sapo.pt'),
  ('sbcglobal.net'),
  ('seznam.cz'),
  ('sfr.fr'),
  ('shaw.ca'),
  ('sina.com'),
  ('sky.com'),
  ('sympatico.ca'),
  ('t-online.de'),
  ('talktalk.net'),
  ('telus.net'),
  ('terra.com.br'),
  ('tiscali.it'),
  ('tut.by'),
  ('tuta.io'),
  ('tutamail.com'),
  ('tutanota.com'),
  ('ukr.net'),
  ('uol.com.br'),
  ('usa.com'),
  ('verizon.net'),
  ('virgilio.it'),
  ('virginmedia.com'),
  ('wanadoo.fr'),
  ('web.de'),
  ('windowslive.com'),
  ('wp.pl'),
  ('ya.ru'),
  ('yahoo.ca'),
  ('yahoo.co.jp'),
  ('yahoo.co.uk'),
  ('yahoo.com'),
  ('yahoo.com.au'),
  ('yahoo.com.br'),
  ('yahoo.com.mx'),
  ('yahoo.com.tr'),
  ('yahoo.de'),
  ('yahoo.es'),
  ('yahoo.fr'),
  ('yahoo.in'),
  ('yahoo.it'),
  ('yandex.by'),
  ('yandex.com'),
  ('yandex.kz'),
  ('yandex.ru'),
  ('yandex.ua'),
  ('ymail.com'),
  ('zoho.com'),
  ('zohomail.com')
on conflict do nothing;

create or replace function public.is_signup_email_allowed(_email text, _provider text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  dom text := lower(split_part(coalesce(_email, ''), '@', 2));
  d text := dom;
begin
  if dom = '' or position('.' in dom) = 0 then return false; end if;
  -- a known throw-away provider is refused whatever the rest says
  while position('.' in d) > 0 loop
    if exists (select 1 from public.blocked_email_domains b where b.domain = d) then return false; end if;
    d := substr(d, position('.' in d) + 1);
  end loop;
  -- Google / Apple / etc. sign-ins are verified by the provider
  if coalesce(_provider, 'email') <> 'email' then return true; end if;
  if exists (select 1 from public.allowed_email_domains a where a.domain = dom) then return true; end if;
  -- schools and governments: x.edu, x.ac.uk, x.edu.au, x.gov, x.gov.uk ...
  if dom ~ '\.(edu|gov|mil)$' or dom ~ '\.(edu|ac|gov)\.[a-z]{2}$' then return true; end if;
  return false;
end;
$$;
revoke all on function public.is_signup_email_allowed(text, text) from public, anon, authenticated;

-- same triggers as before (insert + email change), now using the allow-list rule
create or replace function public.block_disposable_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null
     and not public.is_signup_email_allowed(new.email, new.raw_app_meta_data ->> 'provider') then
    raise exception 'email_domain_not_allowed: use a mainstream email address or Google sign-in' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.block_disposable_signup() from public, anon, authenticated;
