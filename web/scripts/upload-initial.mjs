// 처음 넣는 11개를 Supabase 에 올린다. prepare-assets.mjs 를 먼저 돌려 data/upload/ 를 만들어 둔다.
//
//   npm run assets:upload            아직 목록에 없는 것만 올린다
//   npm run assets:upload -- --force 이미 있는 것도 새 파일로 바꾼다
//   npm run assets:upload -- --force --only=moktak   적은 아이디만 다룬다(쉼표로 여러 개)
//
// 관리자 계정으로 로그인해서 올린다. 규칙을 건너뛰는 비밀 열쇠는 쓰지 않는다.
// 관리자의 이메일과 비밀번호는 web/.env.admin.local 에 적는다(저장소에 올리지 않는 파일이다).
//   ADMIN_EMAIL=...
//   ADMIN_PASSWORD=...
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '..', '..', 'data', 'upload');
const BUCKET = 'asmr';
const force = process.argv.includes('--force');
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? new Set(onlyArg.slice(7).split(',')) : null;

const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!url || !key) throw new Error('.env.local 에 Supabase 주소와 공개용 열쇠가 없습니다.');
if (!email || !password) throw new Error('.env.admin.local 에 ADMIN_EMAIL 과 ADMIN_PASSWORD 를 적어 주세요.');

const supabase = createClient(url, key, { auth: { persistSession: false } });
const TYPES = { '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const tag = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');

// 파일 하나를 "종류/아이디/역할-꼬리표.확장자" 로 올리고 저장소 경로를 돌려준다.
async function upload(kind, id, file, t) {
  const ext = path.extname(file), role = path.basename(file, ext);
  const dest = `${kind}/${id}/${role}-${t}${ext}`;
  const body = fs.readFileSync(path.join(OUT, kind, id, file));
  const { error } = await supabase.storage.from(BUCKET).upload(dest, body, { contentType: TYPES[ext], cacheControl: '31536000', upsert: false });
  if (error) throw new Error(`${dest} 올리기 실패: ${error.message}`);
  return dest;
}

async function putAsset(kind, def, order, existing) {
  if (only && !only.has(def.id)) return;
  if (existing && !force) {
    console.log(`건너뜀 ${def.id} (이미 있음)`);
    return;
  }
  const t = tag();
  const uploaded = [];
  try {
    // 1. 파일을 먼저 올린다.
    const cache = new Map();
    const put = async (file) => {
      if (!cache.has(file)) {
        cache.set(file, await upload(kind, def.id, file, t));
        uploaded.push(cache.get(file));
      }
      return cache.get(file);
    };
    const images = kind === 'background' ? [await put(def.image)] : [];
    if (kind === 'object') for (const f of def.images) images.push(await put(f));
    const sound = await put(def.sound);
    const motion = def.motion ? { ...def.motion, tool_path: await put(def.tool) } : null;

    // 2. 모든 파일이 올라가면 목록에 한 줄을 넣는다.
    const row = {
      id: def.id, kind, name: def.name, source_title: def.source_title, image_paths: images, sound_path: sound,
      base_height: kind === 'object' ? def.base_height : null,
      default_interval: kind === 'object' ? def.default_interval : null,
      jitter: kind === 'object' ? def.jitter : false,
      frame_seconds: kind === 'object' ? def.frame_seconds : 0.15,
      motion,
    };
    if (!existing) row.sort_order = order; // 바꿀 때는 관리 화면에서 정한 순서를 그대로 둔다
    const { error } = existing
      ? await supabase.from('assets').update(row).eq('id', def.id)
      : await supabase.from('assets').insert(row);
    if (error) throw new Error(`${def.id} 목록에 넣기 실패: ${error.message}`);
    console.log(`${existing ? '바꿈  ' : '올림  '} ${def.id} (파일 ${uploaded.length}개)`);

    // 예전 파일은 새 파일이 목록에 들어간 뒤에 지운다.
    if (existing) {
      const old = [...existing.image_paths, existing.sound_path, existing.motion?.tool_path].filter((p) => p && !uploaded.includes(p));
      if (old.length) await supabase.storage.from(BUCKET).remove([...new Set(old)]);
    }
  } catch (e) {
    // 3. 실패하면 방금 올린 파일을 지운다. 목록에는 있는데 파일은 없는 줄이 생기지 않게 한다.
    if (uploaded.length) await supabase.storage.from(BUCKET).remove(uploaded);
    throw e;
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));

const { data: login, error: loginError } = await supabase.auth.signInWithPassword({ email, password });
if (loginError) throw new Error('로그인 실패: ' + loginError.message);
const { data: me } = await supabase.from('admins').select('user_id').eq('user_id', login.user.id).maybeSingle();
if (!me) throw new Error('이 계정은 관리자 목록(admins)에 없습니다.');

const { data: rows, error: listError } = await supabase.from('assets').select('id, image_paths, sound_path, motion');
if (listError) throw new Error('목록 읽기 실패: ' + listError.message);
const have = new Map(rows.map((r) => [r.id, r]));

let order = 10;
for (const def of Object.values(manifest.backgrounds)) {
  await putAsset('background', def, order, have.get(def.id));
  order += 10;
}
order = 10;
for (const def of Object.values(manifest.objects)) {
  await putAsset('object', def, order, have.get(def.id));
  order += 10;
}
await supabase.auth.signOut();
console.log('끝.');
