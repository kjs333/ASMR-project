# 국립공원 자연의 소리 ASMR 조합 서비스 데이터 구조

작성일: 2026-11-28
고친 날: 2026-11-29 (Supabase에 실제로 만든 내용에 맞춤. 실행한 SQL, 치는 도구의 움직임 값, 처음 넣는 것을 올린 방법, 만들면서 확인한 결과)
상태: Supabase에 만들어 쓰는 중. 테이블, 저장소, 읽기·쓰기 규칙을 만들었고 처음 넣는 11개를 올렸다.

무엇을 만드는지는 [PRD](PRD.md)에, 어떻게 보이는지는 [디자인](design.md)에, 데이터를 어디에 어떤 모양으로 두는지는 이 문서에 적는다.

## 1. 한눈에 보기

| 데이터 | 두는 곳 | 누가 읽나 | 누가 바꾸나 |
|---|---|---|---|
| 소리와 그림 파일 | Supabase 파일 저장소 | 누구나 | 관리자 |
| 소리와 그림의 목록 | Supabase DB의 테이블 하나 | 누구나 | 관리자 |
| 관리자 계정 | Supabase 로그인 기능 | 해당 없음 | Supabase 화면에서 직접 |
| 사용자가 꾸민 풍경 | 사용자의 브라우저 | 그 브라우저의 사용자 | 그 브라우저의 사용자 |

- 사이트는 열릴 때마다 목록을 Supabase에서 읽는다. 그래서 관리자가 목록에 하나를 추가하면 사이트를 다시 배포하지 않아도 나타난다.
- 방문자는 회원 가입도 로그인도 하지 않는다. 로그인은 관리 화면에만 있다.
- 꾸민 풍경은 서버로 보내지 않는다.

## 2. 파일 저장소

### 저장소

| 항목 | 값 |
|---|---|
| 이름 | `asmr` |
| 공개 여부 | 공개. 파일 주소를 아는 사람은 누구나 읽을 수 있다. |
| 쓰기 | 관리자만. |
| 한 파일의 크기 | 8MB까지. 저장소에 걸어 둔 상한이다. 배경 소리를 5분으로 늘리면서 2MB에서 올렸다(2026-11-30). |
| 받는 형식 | WebP 그림과 MP3 소리만. |

### 폴더와 파일 이름

```
asmr/
  background/
    wondobong/
      image-k3f9a2.webp
      sound-k3f9a2.mp3
  object/
    cuckoo/
      frame-1-p7x1c4.webp
      frame-2-p7x1c4.webp
      sound-p7x1c4.mp3
    bell/
      frame-1-m2q8d0.webp
      tool-m2q8d0.webp
      sound-m2q8d0.mp3
```

- 경로는 `종류/아이디/역할-꼬리표.확장자`다.
- 폴더와 파일 이름에는 영문 소문자, 숫자, 하이픈만 쓴다. 한글 이름은 쓰지 않는다. 화면에 보이는 한글 이름은 목록 테이블에 따로 둔다.
- 꼬리표는 올릴 때마다 새로 붙이는 짧은 임의 글자다. 파일을 바꿀 때 같은 이름으로 덮어쓰지 않고 새 이름으로 올린다. 같은 주소의 파일은 브라우저와 전송망이 예전 것을 계속 보여 줄 수 있기 때문이다. 예전 파일은 새 파일이 목록에 들어간 뒤에 지운다.

### 파일 형식

| 종류 | 형식 | 크기 기준 | 한 파일의 상한 |
|---|---|---|---|
| 배경 그림 | WebP | 1920×1080 (16:9) | 1MB |
| 오브젝트 그림 | WebP, 투명 바탕 | 긴 변 768px | 500KB |
| 배경 소리 | MP3, 스테레오, 128kbps | 5분 안팎의 반복 구간 (4.7MB쯤) | 8MB |
| 오브젝트 소리 | MP3, 모노 | 한 번 울리는 조각 | 500KB |
| 계속 이어지는 오브젝트의 소리 | MP3, 모노 | 3~5분의 반복 구간 | 8MB |

- 그림은 관리 화면이 올리기 전에 위 크기의 WebP로 바꾼다. 관리자는 원본 PNG를 그대로 고르면 된다.
- 소리는 관리 화면이 손질하지 않는다. 자르고 음량을 맞춘 파일을 올려야 한다. 손질은 내 컴퓨터의 스크립트로 한다.
- 처음 넣는 11개를 이 기준으로 바꾸면 전체가 수 MB 정도일 것으로 본다(추정, 바꿔 본 뒤 확인).

## 3. 목록 테이블 `assets`

배경과 오브젝트를 한 테이블에 둔다. 한 줄이 선택 창의 칸 하나다.

| 칸 | 형식 | 필수 | 배경 | 오브젝트 | 설명 |
|---|---|---|---|---|---|
| `id` | 글자 | 필수 | 씀 | 씀 | 영문 아이디. 영문 소문자, 숫자, 하이픈으로 3~40자. 한 번 정하면 바꾸지 않는다. |
| `kind` | 글자 | 필수 | 씀 | 씀 | `background` 또는 `object`. |
| `name` | 글자 | 필수 | 씀 | 씀 | 화면에 보이는 이름. 예: 뻐꾸기. |
| `source_title` | 글자 | 필수 | 씀 | 씀 | 원본 자료의 제목. 출처 표시에 쓴다. 예: 속리산 뻐꾸기 소리. |
| `source_url` | 글자 | 선택 | 씀 | 씀 | 공공데이터포털의 원본 자료 주소. |
| `image_paths` | 글자 목록 | 필수 | 1개 | 1개 이상 | 그림 파일의 저장소 경로. 오브젝트는 움직임 순서대로 적는다. 같은 경로를 여러 번 적어도 된다. |
| `sound_path` | 글자 | 필수 | 씀 | 씀 | 소리 파일의 저장소 경로. |
| `base_height` | 수 | 오브젝트 필수 | 비움 | 씀 | 기본 크기. 풍경 영역 높이에 대한 오브젝트 높이의 비율이다. 0.05~0.6. 예: 뻐꾸기 0.17. |
| `default_interval` | 수 | 오브젝트 필수 | 비움 | 씀 | 빠르기의 기본값. 한 번 울린 뒤 다음에 울릴 때까지 쉬는 초. 0.5~30. |
| `jitter` | 참·거짓 | 필수 | 거짓 | 씀 | 참이면 간격을 20% 안팎으로 흔든다. 살아 있는 것의 소리에 쓴다. 기본은 거짓. |
| `frame_seconds` | 수 | 필수 | 기본값 | 씀 | 소리가 울리는 동안 그림 한 장을 보여 주는 초. 기본 0.15. |
| `continuous` | 참·거짓 | 필수 | 거짓 | 일부 | 참이면 계속 이어지는 오브젝트다. 쉬는 시간 없이 소리를 배경처럼 끝과 처음을 겹쳐 되풀이한다. `default_interval`과 `jitter`는 쓰지 않고, 디테일 창에 빠르기가 나오지 않는다. 치는 도구가 있는 오브젝트에는 쓸 수 없다. 기본은 거짓(2026-11-30 추가). |
| `motion` | 묶음 값 | 선택 | 비움 | 일부 | 치는 도구가 따로 있는 오브젝트의 움직임 설정. 비어 있으면 그림 바꾸기로 움직인다. 아래 설명 참고. |
| `sort_order` | 정수 | 필수 | 씀 | 씀 | 선택 창에 늘어놓는 순서. 작은 수가 앞이다. |
| `is_published` | 참·거짓 | 필수 | 씀 | 씀 | 거짓이면 사이트에 보이지 않는다. 기본은 참. |
| `created_at` | 시각 | 자동 | 씀 | 씀 | 만든 시각. |
| `updated_at` | 시각 | 자동 | 씀 | 씀 | 마지막으로 고친 시각. |

### 오브젝트의 움직임

움직임은 두 가지이고, 그림 바꾸기에는 계속 이어지는 경우가 따로 있다.

- **그림 바꾸기 (기본):** 소리가 울리는 동안 `image_paths`의 그림을 `frame_seconds`마다 차례로 바꿔 보여 주고, 소리가 끝나면 첫 장으로 돌아간다. 첫 장은 가만히 있을 때의 그림이고, 울리기 시작하면 둘째 장부터 넘긴다. 그림이 한 장뿐이면 움직이지 않는다. 뻐꾸기(2장)와 풍탁(4장)이 여기에 든다. 풍탁처럼 왔다 갔다 하는 움직임은 같은 그림의 경로를 순서대로 되풀이해 적어서 만든다.
- **계속 이어지는 오브젝트:** `continuous`가 참이면 소리가 쉬지 않으므로 그림도 켜져 있는 동안 내내 `frame_seconds`마다 넘어간다. 그림이 한 장이면 가만히 있다. 소리는 3~5분짜리 MP3를 쓰고 상한은 배경 소리와 같은 8MB다. 샘물처럼 계속 흐르는 소리에 쓴다.
- **치는 도구:** 몸통 그림은 그대로 두고, 따로 있는 도구 그림이 소리가 울릴 때 몸통을 치고 돌아온다. 범종과 당목, 목탁과 목탁채가 여기에 든다. `motion`에 도구 그림의 경로, 도구가 도는 축의 위치, 몸통에 대한 도구의 자리와 크기, 치는 각도를 적는다.

`motion`의 모양은 다음과 같다. 아래는 실제로 넣은 범종의 값이다.

```json
{
  "type": "strike",
  "tool_path": "object/bell/tool-xxxxxx.webp",
  "tool_box": { "x": -0.9349, "y": -0.0826, "width": 0.8938 },
  "pivot": { "x": 0.5111, "y": 0.0008 },
  "rest_angle": 0,
  "hit_angle": -2.7108,
  "flip": false,
  "windup_angle": 9,
  "windup_seconds": 0.7,
  "swing_seconds": 0.3,
  "recover_seconds": 2.5,
  "ring": true,
  "body_pivot": { "x": 0.5048, "y": 0 },
  "body_wobble": 1.3
}
```

| 칸 | 필수 | 설명 |
|---|---|---|
| `type` | 필수 | `strike` 하나뿐이다. |
| `tool_path` | 필수 | 도구 그림의 저장소 경로. |
| `tool_box` | 필수 | 도구 그림을 놓는 자리. `x`는 몸통 그림의 폭, `y`는 몸통 그림의 높이에 대한 비율로 적은 도구 그림의 왼쪽 위 자리다. `width`는 몸통 그림의 폭에 대한 도구 그림의 폭이다. 몸통 밖에 놓이면 0보다 작거나 1보다 크다. |
| `pivot` | 필수 | 도구가 도는 축. 도구 그림의 폭과 높이에 대한 비율이다. |
| `rest_angle` | 필수 | 가만히 있을 때의 각도(도). 양수가 시계 방향이다. |
| `hit_angle` | 필수 | 몸통에 닿을 때의 각도(도). |
| `flip` | 필수 | 참이면 화면에서 도구 그림을 좌우로 뒤집어 놓는다. 처음 넣은 목탁채는 뒤집은 그림을 저장해 두었으므로 거짓이다. |
| `windup_angle` | 선택 | 치기 전에 가만히 있는 각도에서 더 뒤로 당기는 각도. 없으면 당기지 않는다. |
| `windup_seconds` | 선택 | 뒤로 당기는 데 걸리는 시간(초). |
| `swing_seconds` | 선택 | 휘둘러 닿을 때까지의 시간(초). 기본 0.1. |
| `recover_seconds` | 선택 | 치고 나서 제자리로 돌아오는 시간(초). 기본 0.15. |
| `ring` | 선택 | 참이면 치고 나서 흔들리며 잦아든다(범종의 당목). 거짓이면 곧게 돌아온다(목탁채). |
| `body_pivot` | 선택 | 몸통이 흔들릴 때의 축. 몸통 그림의 폭과 높이에 대한 비율이다. |
| `body_wobble` | 선택 | 칠 때 몸통이 흔들리는 폭(도). 없으면 몸통은 움직이지 않는다. |

`windup_angle`부터 아래 일곱 칸은 시험 페이지의 움직임(당목을 뒤로 당겼다가 치고 흔들리는 것, 종이 조금 흔들리는 것)을 옮기려고 2026-11-29에 더했다.

치는 도구의 값은 그림을 보며 맞춰야 해서 관리 화면에서 새로 만들지 않는다. 처음 넣는 범종과 목탁의 값은 시험 페이지에서 맞춰 둔 것을 옮겨 넣는다. 관리 화면에서 새로 추가하는 오브젝트는 그림 바꾸기만 쓴다.

**치는 도구가 있는 오브젝트를 새로 넣을 때 (2026-11-28 결정):** 북이나 징처럼 치는 도구가 따로 있는 오브젝트는 치는 모습을 여러 장으로 그려 그림 바꾸기로 올리지 않고, 범종과 목탁처럼 도구를 따로 움직이는 방식으로 넣는다. 이때 `motion`의 값은 그림을 보며 맞춰야 하므로 관리 화면에서 하지 않고 Claude에게 맡긴다. 관리 화면에는 이 내용을 알리는 안내를 적는다(5절 참고).

### 지켜야 할 조건

- `kind`가 `background`이면 `image_paths`는 1개이고, `base_height`와 `default_interval`과 `motion`은 비운다.
- `kind`가 `object`이면 `image_paths`는 1개 이상 8개 이하이고, `base_height`와 `default_interval`은 반드시 있다.
- `id`는 지운 뒤에도 다시 쓰지 않는다. 사용자의 브라우저에 저장된 풍경이 이 아이디를 가리키기 때문이다.

### 테이블을 만드는 SQL

2026-11-29에 실행한 것이다. 처음 초안에서 달라진 점은 고칠 때마다 `updated_at`을 지금 시각으로 바꾸는 장치를 더한 것이다.

```sql
create table public.assets (
  id text primary key
    check (id ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  kind text not null
    check (kind in ('background', 'object')),
  name text not null,
  source_title text not null,
  source_url text,
  image_paths text[] not null
    check (cardinality(image_paths) between 1 and 8),
  sound_path text not null,
  base_height numeric
    check (base_height between 0.05 and 0.6),
  default_interval numeric
    check (default_interval between 0.5 and 30),
  jitter boolean not null default false,
  frame_seconds numeric not null default 0.15
    check (frame_seconds between 0.05 and 2),
  motion jsonb,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint background_shape check (
    kind <> 'background'
    or (cardinality(image_paths) = 1
        and base_height is null
        and default_interval is null
        and motion is null)
  ),
  constraint object_shape check (
    kind <> 'object'
    or (base_height is not null and default_interval is not null)
  )
);

create index assets_list_idx on public.assets (kind, sort_order);

-- 2026-11-30 에 더한 것: 계속 이어지는 오브젝트
alter table public.assets
  add column continuous boolean not null default false;
alter table public.assets
  add constraint continuous_shape check (
    not continuous or (kind = 'object' and motion is null)
  );

-- 고칠 때마다 updated_at 을 지금 시각으로
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger assets_set_updated_at
  before update on public.assets
  for each row execute function public.set_updated_at();
```

## 4. 관리자와 읽기·쓰기 규칙

### 관리자 계정

- 계정은 하나다. Supabase 화면에서 이메일과 비밀번호로 직접 만든다.
- Supabase 설정에서 새 가입을 끈다. 사이트에는 회원 가입 화면을 만들지 않는다.
- 관리자가 누구인지는 `admins` 테이블에 적어 둔다. 가입을 끄는 설정이 실수로 풀려도 여기에 없는 계정은 아무것도 바꿀 수 없게 하기 위해서다.

```sql
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
```

### 권한

Supabase의 지금 안내는 테이블마다 누가 무엇을 할 수 있는지를 직접 적으라고 한다. 그래서 필요한 만큼만 준다. 로그인하지 않은 사람은 목록을 읽기만 하고, 로그인한 사람은 아래의 줄 단위 규칙이 허용할 때만 바꿀 수 있다.

```sql
revoke all on table public.assets from anon, authenticated;
revoke all on table public.admins from anon, authenticated;
grant select on table public.assets to anon;
grant select, insert, update, delete on table public.assets to authenticated;
grant select on table public.admins to authenticated;
```

### 규칙

| 대상 | 읽기 | 추가·고치기·지우기 |
|---|---|---|
| `assets` 테이블 | 누구나. 단 공개된 줄(`is_published`가 참)만. 관리자는 모든 줄. | 관리자만 |
| `admins` 테이블 | 관리자 본인의 줄만 | 아무도 못 함. Supabase 화면에서만 바꾼다. |
| 저장소 `asmr`의 파일 | 누구나 | 관리자만 |

```sql
alter table public.assets enable row level security;
alter table public.admins enable row level security;

create policy "공개된 목록은 누구나 읽는다"
  on public.assets for select
  to anon, authenticated
  using (is_published);

create policy "관리자는 모든 목록을 읽는다"
  on public.assets for select
  to authenticated
  using ((select auth.uid()) in (select user_id from public.admins));

create policy "관리자만 목록을 추가한다"
  on public.assets for insert
  to authenticated
  with check ((select auth.uid()) in (select user_id from public.admins));

create policy "관리자만 목록을 고친다"
  on public.assets for update
  to authenticated
  using ((select auth.uid()) in (select user_id from public.admins))
  with check ((select auth.uid()) in (select user_id from public.admins));

create policy "관리자만 목록을 지운다"
  on public.assets for delete
  to authenticated
  using ((select auth.uid()) in (select user_id from public.admins));

create policy "관리자는 자기 줄을 읽는다"
  on public.admins for select
  to authenticated
  using (user_id = (select auth.uid()));
```

저장소의 파일에도 같은 규칙을 건다. 읽기는 저장소를 공개로 두는 것으로 열리고, 올리기·바꾸기·지우기는 관리자에게만 허용한다. 첫 문장은 저장소를 만드는 것이다.

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asmr', 'asmr', true, 8388608, array['image/webp', 'audio/mpeg']);

create policy "관리자만 파일을 올린다"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'asmr'
    and (select auth.uid()) in (select user_id from public.admins));

create policy "관리자만 파일을 바꾼다"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'asmr'
    and (select auth.uid()) in (select user_id from public.admins))
  with check (bucket_id = 'asmr'
    and (select auth.uid()) in (select user_id from public.admins));

create policy "관리자만 파일을 지운다"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'asmr'
    and (select auth.uid()) in (select user_id from public.admins));
```

### 열쇠

- 사이트에는 공개용 열쇠만 넣는다. 이 열쇠는 방문자의 브라우저에 그대로 보이며, 위 규칙이 허용한 일만 할 수 있다.
- 규칙을 건너뛰는 비밀 열쇠는 사이트 코드와 저장소 어디에도 넣지 않는다.
- 설정 이름은 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`다.

## 5. 관리 화면

주소는 `/admin`이다. 사이트의 다른 화면에서 이 주소로 가는 링크는 두지 않는다. 로그인하지 않았으면 로그인 칸만 보이고, 로그인하면 아래 일을 할 수 있다.

| 하는 일 | 내용 |
|---|---|
| 목록 보기 | 배경과 오브젝트를 순서대로 보여 준다. 숨긴 것도 보인다. |
| 추가 | 아래 입력 항목을 채워 올린다. |
| 고치기 | 이름, 출처, 순서, 기본 크기, 빠르기 기본값, 간격 흔들기, 그림 넘기는 시간을 바꾼다. 그림과 소리 파일을 바꾼다. 아이디와 종류는 바꾸지 못한다. |
| 숨기기 | 사이트에 보이지 않게 한다. 다시 보이게 할 수 있다. |
| 지우기 | 목록에서 지우고 파일도 지운다. 되돌릴 수 없으므로 한 번 더 묻는다. |

### 추가할 때의 입력 항목

| 항목 | 배경 | 오브젝트 | 비고 |
|---|---|---|---|
| 종류 | 고름 | 고름 | 배경 또는 오브젝트. |
| 아이디 | 적음 | 적음 | 영문 소문자, 숫자, 하이픈. 이미 있는 아이디면 받지 않는다. |
| 이름 | 적음 | 적음 | 화면에 보이는 이름. |
| 원본 자료의 제목 | 적음 | 적음 | 출처 표시용. |
| 원본 자료의 주소 | 선택 | 선택 | |
| 그림 | 1장 | 1장 이상 | 원본 PNG를 고르면 화면이 크기와 형식을 바꿔 올린다. 오브젝트는 움직임 순서대로 고르고, 모든 장의 크기가 같아야 한다. 화면은 그림을 잘라 맞추지 않고 그대로 겹쳐 놓기 때문이다. |
| 소리 | 1개 | 1개 | 손질을 마친 MP3. |
| 기본 크기 | 없음 | 적음 | 미리 보기에서 풍경 위에 놓인 크기를 보며 정한다. |
| 빠르기 기본값 | 없음 | 적음 | 0.5~30초. |
| 간격 흔들기 | 없음 | 고름 | 살아 있는 것의 소리이면 켠다. |
| 그림 넘기는 시간 | 없음 | 적음 | 기본 0.15초. |

### 치는 도구에 대한 안내

관리 화면에서 추가하는 오브젝트는 그림 바꾸기로만 움직인다. 그래서 오브젝트를 추가하는 화면의 그림 고르는 칸 가까이에 아래 뜻의 안내를 적는다. 문구는 만들 때 다듬는다.

> 여기서 추가하는 오브젝트는 올린 그림을 차례로 넘기는 방식으로 움직입니다. 당목이나 목탁채처럼 치는 도구가 따로 움직이는 오브젝트는 도구의 자리와 각도를 맞추는 작업이 필요해서 이 화면에서는 추가할 수 없습니다. Claude에게 맡겨 주세요.

목록에서 범종과 목탁처럼 치는 도구를 쓰는 오브젝트를 고칠 때에도, 도구의 움직임 값은 이 화면에서 바꿀 수 없다는 것을 함께 보여 준다.

### 올리는 순서

1. 파일을 먼저 저장소에 올린다.
2. 모든 파일이 올라가면 목록에 한 줄을 넣는다.
3. 2번이 실패하면 방금 올린 파일을 지운다.

이 순서라야 목록에는 있는데 파일은 없는 줄이 생기지 않는다.

### 지우기와 숨기기

- 이미 누군가의 풍경에 쓰인 것을 지우면 그 사람의 풍경에서 그 그림이 사라진다. 그래서 평소에는 지우기보다 숨기기를 쓴다.
- 사이트는 저장된 풍경을 열 때 목록에 없는 아이디를 만나면 그 그림만 조용히 건너뛴다. 오류를 내거나 풍경 전체를 버리지 않는다.
- 숨긴 것은 선택 창에 나오지 않지만, 이미 풍경에 올라가 있는 것도 함께 보이지 않게 된다.

## 6. 브라우저에 저장하는 풍경

브라우저 저장소에 `asmr-scene`이라는 이름으로 한 덩어리를 저장한다.

```json
{
  "version": 1,
  "masterVolume": 0.8,
  "background": { "type": "image", "assetId": "wondobong", "volume": 0.7 },
  "objects": [
    {
      "key": "o-1a2b3c",
      "assetId": "cuckoo",
      "x": 0.3,
      "y": 0.34,
      "scale": 1,
      "volume": 0.8,
      "interval": 5,
      "pan": false,
      "depth": false,
      "flip": false
    }
  ]
}
```

| 칸 | 범위 | 설명 |
|---|---|---|
| `version` | 1 | 저장 모양의 판. 모양을 바꾸면 올린다. |
| `masterVolume` | 0~1 | 전체 음량. |
| `background` | | 그림 배경이면 `{ "type": "image", "assetId", "volume" }`. 색 배경이면 `{ "type": "color", "color" }`이고, `color`는 `#ACB6C2` 같은 색 값이거나 투명일 때 `null`이다. |
| `objects` | 0~8개 | 올린 오브젝트들. 뒤에 있을수록 위에 그려진다. |
| `objects[].key` | | 오브젝트 하나하나를 구분하는 값. 같은 오브젝트를 여러 개 올릴 수 있어서 필요하다. |
| `objects[].assetId` | | 목록의 아이디. |
| `objects[].x`, `y` | 0~1 | 오브젝트 가운데의 자리. 풍경 영역의 폭과 높이에 대한 비율이다. |
| `objects[].scale` | 0.4~2.5 | 기본 크기에 대한 배율. |
| `objects[].volume` | 0~1 | 그 오브젝트의 음량. |
| `objects[].interval` | 0.5~30 | 빠르기. 쉬는 초. |
| `objects[].pan` | 참·거짓 | 위치와 소리의 연결. |
| `objects[].depth` | 참·거짓 | 원근감. |
| `objects[].flip` | 참·거짓 | 좌우 반전. 그림만 뒤집고 소리는 그대로다. 이 칸이 없는 예전 풍경은 거짓으로 읽는다(2026-11-30 추가, `version`은 올리지 않았다). |

- 저장한 풍경이 없거나, 읽을 수 없는 모양이거나, 모르는 `version`이면 저장한 풍경이 없는 것으로 보고 첫 방문 안내를 보여 준다.
- 범위를 벗어난 값은 범위 안으로 맞춰서 쓴다.
- 자리와 크기를 픽셀이 아니라 비율로 저장하므로, 화면 크기가 달라도 같은 풍경으로 보인다.

## 7. 처음 넣는 목록

시험 페이지를 만들 때 준비한 11개다. 2026-11-29에 모두 올렸다. 기본 크기는 시험 페이지에서 쓰던 값이고(목탁만 다르다. 표 아래 참고), 빠르기 기본값은 PRD의 값이다.

### 배경

| 아이디 | 이름 | 원본 자료의 제목 |
|---|---|---|
| `wondobong` | 북한산 원도봉계곡의 여름 | 북한산 원도봉계곡의 여름 |
| `wangdeungjae` | 지리산 왕등재 습지의 여름 | 지리산 왕등재 습지의 여름 |
| `baegundong` | 가야산 백운동에 내려앉은 빗소리 | 가야산 백운동에 내려앉은 빗소리 |
| `sangoljjagi` | 지리산 산골짜기의 물소리 | 지리산 산골짜기의 물소리 |

### 오브젝트

| 아이디 | 이름 | 원본 자료의 제목 | 그림 | 움직임 | 기본 크기 | 빠르기 기본값 | 간격 흔들기 |
|---|---|---|---|---|---|---|---|
| `cuckoo` | 뻐꾸기 | 속리산 뻐꾸기 소리 | 2장 | 그림 바꾸기 | 0.17 | 5초 | 켬 |
| `thrush` | 되지빠귀 | 속리산 되지빠귀 소리 | 2장 | 그림 바꾸기 | 0.15 | 5초 | 켬 |
| `warbler` | 섬휘파람새 | 한라산 섬휘파람새 소리 | 2장 | 그림 바꾸기 | 0.12 | 5초 | 켬 |
| `frog` | 북방산개구리 | 속리산 북방산개구리 소리 | 2장 | 그림 바꾸기 | 0.12 | 5초 | 켬 |
| `pungtak` | 풍탁 | 지리산 화엄사 풍탁 소리 | 4장 (7칸) | 그림 바꾸기 | 0.26 | 8초 | 끔 |
| `bell` | 범종 | 지리산 화엄사 범종 타종 | 몸통 1장, 당목 1장 | 치는 도구 | 0.36 | 20초 | 끔 |
| `moktak` | 목탁 | 내장산 학바위 산사 목탁 소리 | 몸통 1장, 목탁채 1장 | 치는 도구 | 0.2 | 1초 | 끔 |

- 풍탁의 그림은 4장이지만 `image_paths`에는 7칸을 적었다. 가운데, 왼쪽 끝, 왼쪽, 가운데, 오른쪽, 가운데, 왼쪽 순이다. 첫 칸(가운데)이 가만히 있을 때의 그림이고, 울리는 동안 나머지를 차례로 넘겨 좌우로 흔들리게 한다. 한 장을 보여 주는 시간은 0.17초다.
- 목탁은 몸통과 목탁채를 함께 오른쪽으로 90도 돌려 넣었다(2026-11-29, 놓인 방향이 어색해서). 돌리면 그림의 높이가 길어지므로, 보이는 크기를 지키려고 기본 크기를 0.13에서 0.2로 바꿨다.
- 새와 개구리의 그림은 장마다 발의 높이가 조금씩 달라서, 발을 맞춘 뒤 모든 장을 같은 크기로 잘라 넣었다.
- 풍탁은 바람에 울리는 소리라 간격을 흔드는 쪽이 자연스러울 수 있다. 들어 보고 정한다.

### 그림과 소리를 준비한 방법

원본은 그대로 두고, 스크립트(`web/scripts/prepare-assets.mjs`)로 올릴 파일을 따로 만든다.

- 배경 그림은 1920×1080 WebP로, 오브젝트 그림은 불투명한 부분만 남기고 잘라 긴 변 768px WebP로 바꾼다.
- 배경 소리는 원본 영상에서 음량이 가장 고른 5분을 고른다. 영상이 5분이면 앞 15초와 뒤 10초를 뺀 4분 35초를 쓴다. 처음에는 60초였는데 되풀이되는 것이 들려서 늘렸다(2026-11-30).
- 배경 소리는 길어서 통째로 메모리에 풀지 않고 받으면서 바로 튼다. 끝나기 3초 전에 같은 파일을 하나 더 틀어 끝과 처음을 겹친다. 오브젝트 소리는 짧으므로 전처럼 다 받아서 튼다.
- 오브젝트 소리는 한 번 울리는 조각을 자동으로 고른다. 음량이 문턱을 넘는 구간을 찾아, 길이가 알맞고 앞뒤가 조용하고 소리가 큰 것을 고른다. 귀로 듣고 고른 것이 아니므로, 들어 보고 어색하면 스크립트의 값을 바꿔 다시 만든다.
- 풍탁만 구간을 직접 지정했다(2026-11-29). 원본 영상에 물소리가 내내 깔려 있고 400Hz 부근에 풍탁보다 큰 소리가 있어서, 자동으로 고른 조각에서는 풍탁 소리가 제대로 나지 않았다. 사용자가 들어 보고 고른 3분 46초부터 3.3초를 쓰고, 풍탁의 음역만 남도록 1,300Hz 아래와 8,000Hz 위를 걸러 낸다. 물소리가 완전히 없어지지는 않아서, 일단 이것으로 두고 더 나은 원본이 있으면 바꾼다.
- 섬휘파람새도 구간을 직접 지정했다(2026-11-29). 자동으로 고른 조각에는 다른 새가 크게 지저귀는 소리가 들어 있어서, 그림이 다른 새 소리에 맞춰 움직이는 것처럼 보였다. 음역 그림에서 섬휘파람새가 혼자 우는 26.3초부터 2초를 찾아 쓴다. 그림은 조각이 재생되는 동안 계속 넘어가므로, 조각에는 그 오브젝트의 소리만 들어 있어야 한다.
- 목탁도 구간과 거르는 값을 직접 지정했다(2026-11-29). 원본의 목탁 소리가 아주 작아 14dB쯤 키워야 하는데, 그러면 넓게 깔린 잡음이 치직거린다. 3분 26초의 한 번 치는 소리를 쓰고, 목탁 소리가 있는 300~2,500Hz만 남긴 뒤 잡음 줄이기를 한다.
- 범종도 구간과 거르는 값을 직접 지정했다(2026-11-29). 자동으로 고른 14초 조각은 9초 뒤부터 풍경 소리가 섞여 있었다. 0분 58초의 타종에서 9초만 쓰고 끝 3초를 서서히 줄인다. 종과 상관없이 깔린 100Hz 아래의 웅웅거림은 걸러 낸다.
- 소리 파일의 크기 기준을 6dB 낮췄다(2026-11-29). 배경은 평균 -33dB, 오브젝트는 가장 큰 순간이 -9dB가 되게 맞춘다(전에는 -27dB, -3dB). 범종만 예외로 -3dB에 둔다. 종소리가 160~250Hz의 낮은 음이라 배경 위에서 다른 오브젝트보다 잘 들리지 않았는데, 범종 조각은 이미 최대 크기에 닿아 있어 더 키울 수 없었다. 치는 순간을 눌러서 울림만 키우는 방법은 일부만 커져서 쓰지 않고, 다른 소리를 낮추는 쪽을 골랐다.

## 8. 사이트가 목록을 읽는 방식

- 사이트가 열리면 `assets`에서 공개된 줄을 종류와 순서대로 읽는다.
- 파일 주소는 저장소의 공개 주소 앞부분에 `image_paths`나 `sound_path`를 붙여 만든다.
- 그림과 소리 파일은 목록을 읽을 때 받지 않고, 풍경에 올라갈 때 받는다. 선택 창의 칸에 보이는 그림만 먼저 받는다.
- 목록을 읽지 못하면 "목록을 불러오지 못했어요"와 다시 시도 버튼을 보여 준다.

### 처음 넣는 것을 올리는 방법

그림과 소리는 사이트 폴더 안에 두지 않고 처음부터 Supabase에 올린다(2026-11-29 결정). 그래서 사이트는 언제나 Supabase에서 목록과 파일을 읽는다.

처음 넣는 11개는 올리기 스크립트(`web/scripts/upload-initial.mjs`)로 올렸다.

- 관리자 계정으로 로그인해서 올린다. 규칙을 건너뛰는 비밀 열쇠는 쓰지 않는다.
- 관리자의 이메일과 비밀번호는 `web/.env.admin.local`에 적는다. 저장소에 올리지 않는 파일이다.
- 올리는 순서는 5절의 "올리는 순서"와 같다. 이미 목록에 있는 것은 건너뛰고, 바꿀 때는 새 꼬리표로 올린 뒤 예전 파일을 지운다.
- 치는 도구가 있는 오브젝트(범종, 목탁)는 관리 화면으로 추가할 수 없으므로 이 스크립트로 올린다.

## 9. PRD와의 관계

이 문서로 달라진 내용(목록을 DB에 두기, 관리 화면 추가, 관리자 한 명의 로그인)은 2026-11-29에 PRD에 반영했다. 두 문서의 내용이 다르면 데이터의 모양은 이 문서를, 화면의 동작은 PRD를 따른다.

## 10. 만들면서 확인한 것

| 번호 | 항목 | 결과 |
|---|---|---|
| 1 | 무료 요금제의 한도 | 저장 용량과 전송량은 확인했다(2026-11-30, Supabase 문서). 저장은 조직 전체로 1GB, 전송량은 한 달에 캐시되지 않은 것 5GB와 캐시된 것 5GB다. 사용이 없을 때 프로젝트가 일시 정지되는지와 그 기간은 아직 보지 않았다. 지금 목록에 올라 있는 파일은 모두 합쳐 21MB쯤이고, 저장소에는 목록에서 빠진 예전 파일이 12MB쯤 더 남아 있다. |
| 2 | 저장소의 이름 규칙 | 영문 이름만 써서 문제없이 올라갔다. 한글 이름을 받는지는 확인하지 않았다. |
| 3 | 다른 주소에서 소리 읽기 | 확인했다. 공개 저장소의 파일은 어느 주소에서 요청해도 읽을 수 있게 열려 있어, 사이트가 소리 파일을 받아 가공할 수 있다. |
| 4 | 열쇠의 이름 | 확인했다. 공개용 열쇠는 `sb_publishable_`로 시작하는 새 형식을 쓴다. 설정 이름은 4절에 적은 그대로다. |
| 5 | SQL | 실행했다. 권한을 직접 적으라는 지금 안내에 맞춰 권한 문장을 더했다. 실행 뒤 Supabase의 보안 점검에서 경고가 없었다. 로그인하지 않은 채로 목록에 추가하거나 파일을 올리면 거부되는 것도 확인했다. |
| 6 | 치는 도구의 값 | 범종과 목탁의 값을 시험 페이지에서 옮겼고 화면에서 움직이는 것을 확인했다. 목탁은 90도 돌린 모양으로 다시 계산했다. |
| 7 | 관리자 계정과 새 가입 | 관리자 계정 하나를 만들어 `admins`에 넣었다. 새 가입은 Supabase 화면에서 껐다(사용자가 직접 함). |
