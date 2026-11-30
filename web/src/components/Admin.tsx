'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { BUCKET, fetchAssets, fileUrl, getSupabase } from '@/lib/supabase';
import type { Asset } from '@/lib/types';
import './admin.css';

// 관리 화면. 배경과 오브젝트를 추가하고, 고치고, 숨기고, 지운다. docs/db.md 의 5절을 따른다.
// 누가 무엇을 할 수 있는지는 Supabase 의 읽기·쓰기 규칙이 정한다. 이 화면은 그 위의 입력 창일 뿐이다.

type Kind = 'background' | 'object';

const LIMIT = {
  background: { image: 1024 * 1024, sound: 8 * 1024 * 1024 }, // 소리는 5분 안팎(128kbps 로 4.7MB쯤)
  object: { image: 500 * 1024, sound: 500 * 1024 },
};
const ID_RULE = /^[a-z0-9][a-z0-9-]{2,39}$/;
const tag = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');
const kb = (n: number) => `${Math.round(n / 1024)}KB`;

// 원본 그림을 올릴 크기의 WebP 로 바꾼다. 배경은 1920x1080 으로 채워 자르고, 오브젝트는 긴 변을 768px 로 줄인다.
async function toWebp(file: File, kind: Kind): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (kind === 'background') {
    canvas.width = 1920;
    canvas.height = 1080;
    const ratio = 16 / 9;
    if (sw / sh > ratio) {
      sw = sh * ratio;
      sx = (bmp.width - sw) / 2;
    } else {
      sh = sw / ratio;
      sy = (bmp.height - sh) / 2;
    }
  } else {
    const scale = Math.min(1, 768 / Math.max(sw, sh));
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
  }
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bmp.close();
  // 상한을 넘으면 화질을 낮춰 다시 만든다.
  for (const quality of [0.86, 0.76, 0.64, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob || blob.type !== 'image/webp') throw new Error('이 브라우저는 WebP 로 바꾸지 못합니다.');
    if (blob.size <= LIMIT[kind].image) return blob;
  }
  throw new Error(`그림이 너무 큽니다(${file.name}).`);
}

type FormState = {
  kind: Kind;
  id: string;
  name: string;
  sourceTitle: string;
  sourceUrl: string;
  images: File[];
  sound: File | null;
  baseHeight: string;
  interval: string;
  jitter: boolean;
  continuous: boolean;
  frameSeconds: string;
  sortOrder: string;
};

// 계속 이어지는 오브젝트의 소리는 배경처럼 길어서 배경의 상한을 따른다.
const soundLimit = (kind: Kind, continuous: boolean) => (kind === 'object' && continuous ? LIMIT.background.sound : LIMIT[kind].sound);

const blankForm = (sortOrder: number): FormState => ({
  kind: 'object', id: '', name: '', sourceTitle: '', sourceUrl: '', images: [], sound: null,
  baseHeight: '0.15', interval: '5', jitter: false, continuous: false, frameSeconds: '0.15', sortOrder: String(sortOrder),
});

const formOf = (a: Asset): FormState => ({
  kind: a.kind, id: a.id, name: a.name, sourceTitle: a.source_title, sourceUrl: a.source_url ?? '', images: [], sound: null,
  baseHeight: String(a.base_height ?? 0.15), interval: String(a.default_interval ?? 5), jitter: a.jitter, continuous: a.continuous,
  frameSeconds: String(a.frame_seconds), sortOrder: String(a.sort_order),
});

export default function Admin() {
  const supabase = getSupabase();
  const [session, setSession] = useState<Session | null | undefined>(undefined); // undefined 는 확인 중
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [editing, setEditing] = useState<Asset | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(blankForm(10));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  const refresh = useCallback(async () => {
    try {
      setAssets(await fetchAssets(true));
    } catch (e) {
      setMessage('목록을 불러오지 못했어요: ' + (e as Error).message);
    }
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void supabase
      .from('admins')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        setIsAdmin(!!data);
        if (data) void refresh();
      });
    return () => {
      alive = false;
    };
  }, [supabase, userId, refresh]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setPassword('');
    if (error) setMessage('로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.');
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setIsAdmin(null);
    setAssets([]);
    setEditing(null);
  };

  const openNew = () => {
    setForm(blankForm(Math.max(0, ...assets.map((a) => a.sort_order)) + 10));
    setEditing('new');
    setMessage('');
  };
  const openEdit = (a: Asset) => {
    setForm(formOf(a));
    setEditing(a);
    setMessage('');
  };
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  // 입력한 값을 확인한다. 문제가 있으면 그 까닭을 돌려준다.
  const check = (target: Asset | 'new'): string | null => {
    const isNew = target === 'new';
    const kind = form.kind;
    if (isNew && !ID_RULE.test(form.id)) return '아이디는 영문 소문자, 숫자, 하이픈으로 3~40자여야 해요.';
    if (isNew && assets.some((a) => a.id === form.id)) return '이미 있는 아이디예요.';
    if (!form.name.trim() || !form.sourceTitle.trim()) return '이름과 원본 자료의 제목을 적어 주세요.';
    if (isNew && form.images.length === 0) return '그림을 골라 주세요.';
    if (isNew && !form.sound) return '소리를 골라 주세요.';
    if (kind === 'background' && form.images.length > 1) return '배경 그림은 한 장만 올려요.';
    if (form.images.length > 8) return '그림은 8장까지 올릴 수 있어요.';
    if (form.sound) {
      if (!/\.mp3$/i.test(form.sound.name)) return '소리는 MP3 파일로 올려 주세요.';
      const limit = soundLimit(kind, form.continuous);
      if (form.sound.size > limit) return `소리 파일이 너무 커요(${kb(form.sound.size)}, 상한 ${kb(limit)}).`;
    }
    if (kind === 'object') {
      const h = Number(form.baseHeight), iv = Number(form.interval), fs = Number(form.frameSeconds);
      if (!(h >= 0.05 && h <= 0.6)) return '기본 크기는 0.05~0.6 사이로 적어 주세요.';
      if (!(iv >= 0.5 && iv <= 30)) return '빠르기 기본값은 0.5~30초 사이로 적어 주세요.';
      if (!(fs >= 0.05 && fs <= 2)) return '그림 넘기는 시간은 0.05~2초 사이로 적어 주세요.';
    }
    if (!Number.isInteger(Number(form.sortOrder))) return '순서는 정수로 적어 주세요.';
    return null;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const problem = check(editing);
    if (problem) {
      setMessage(problem);
      return;
    }
    setBusy(true);
    setMessage('올리는 중이에요…');
    const isNew = editing === 'new';
    const kind = form.kind;
    const id = isNew ? form.id : (editing as Asset).id;
    const t = tag();
    const uploaded: string[] = [];
    const storage = supabase.storage.from(BUCKET);
    try {
      // 1. 파일을 먼저 저장소에 올린다. 같은 이름으로 덮어쓰지 않고 새 꼬리표를 붙인다.
      let imagePaths: string[] | null = null;
      if (form.images.length) {
        imagePaths = [];
        for (let i = 0; i < form.images.length; i++) {
          const blob = await toWebp(form.images[i], kind);
          const dest = `${kind}/${id}/${kind === 'background' ? 'image' : `frame-${i + 1}`}-${t}.webp`;
          const { error } = await storage.upload(dest, blob, { contentType: 'image/webp', cacheControl: '31536000' });
          if (error) throw new Error('그림을 올리지 못했어요: ' + error.message);
          uploaded.push(dest);
          imagePaths.push(dest);
        }
      }
      let soundPath: string | null = null;
      if (form.sound) {
        soundPath = `${kind}/${id}/sound-${t}.mp3`;
        const { error } = await storage.upload(soundPath, form.sound, { contentType: 'audio/mpeg', cacheControl: '31536000' });
        if (error) throw new Error('소리를 올리지 못했어요: ' + error.message);
        uploaded.push(soundPath);
      }

      // 2. 모든 파일이 올라가면 목록에 넣는다.
      const fields = {
        name: form.name.trim(),
        source_title: form.sourceTitle.trim(),
        source_url: form.sourceUrl.trim() || null,
        sort_order: Number(form.sortOrder),
        base_height: kind === 'object' ? Number(form.baseHeight) : null,
        default_interval: kind === 'object' ? Number(form.interval) : null,
        jitter: kind === 'object' ? form.jitter : false,
        continuous: kind === 'object' ? form.continuous : false,
        frame_seconds: kind === 'object' ? Number(form.frameSeconds) : 0.15,
      };
      if (isNew) {
        const { error } = await supabase.from('assets').insert({ id, kind, ...fields, image_paths: imagePaths, sound_path: soundPath });
        if (error) throw new Error('목록에 넣지 못했어요: ' + error.message);
      } else {
        const before = editing as Asset;
        const patch = { ...fields, ...(imagePaths ? { image_paths: imagePaths } : {}), ...(soundPath ? { sound_path: soundPath } : {}) };
        const { error } = await supabase.from('assets').update(patch).eq('id', id);
        if (error) throw new Error('고치지 못했어요: ' + error.message);
        // 예전 파일은 새 파일이 목록에 들어간 뒤에 지운다.
        const old = [...(imagePaths ? before.image_paths : []), ...(soundPath ? [before.sound_path] : [])];
        if (old.length) await storage.remove([...new Set(old)]);
      }
      setEditing(null);
      setMessage(isNew ? '추가했어요. 사이트를 새로 열면 나타나요.' : '고쳤어요.');
      await refresh();
    } catch (err) {
      // 3. 실패하면 방금 올린 파일을 지운다.
      if (uploaded.length) await storage.remove(uploaded);
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const togglePublished = async (a: Asset) => {
    setBusy(true);
    const { error } = await supabase.from('assets').update({ is_published: !a.is_published }).eq('id', a.id);
    setBusy(false);
    setMessage(error ? '바꾸지 못했어요: ' + error.message : a.is_published ? `${a.name}을(를) 숨겼어요.` : `${a.name}을(를) 다시 보이게 했어요.`);
    await refresh();
  };

  const remove = async (a: Asset) => {
    const ok = window.confirm(
      `"${a.name}"을(를) 지울까요?\n\n목록과 파일이 함께 지워지고 되돌릴 수 없어요. 이 그림을 쓴 사람의 풍경에서도 사라져요. 잠시 감추려는 것이라면 숨기기를 쓰세요.`,
    );
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.from('assets').delete().eq('id', a.id);
    if (error) {
      setMessage('지우지 못했어요: ' + error.message);
    } else {
      const files = [...a.image_paths, a.sound_path, ...(a.motion ? [a.motion.tool_path] : [])];
      await supabase.storage.from(BUCKET).remove([...new Set(files)]);
      setMessage(`${a.name}을(를) 지웠어요.`);
      if (editing !== 'new' && editing?.id === a.id) setEditing(null);
    }
    setBusy(false);
    await refresh();
  };

  if (session === undefined) return <main className="admin" />;

  if (!session) {
    return (
      <main className="admin admin-login">
        <h1 className="admin-title">관리</h1>
        <form className="admin-form" onSubmit={login}>
          <label>
            이메일
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            비밀번호
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            로그인
          </button>
          {message && <p className="sub" role="status">{message}</p>}
        </form>
      </main>
    );
  }

  if (isAdmin === false) {
    return (
      <main className="admin admin-login">
        <h1 className="admin-title">관리</h1>
        <p>이 계정은 관리자가 아니에요.</p>
        <button type="button" className="btn" onClick={logout}>
          로그아웃
        </button>
      </main>
    );
  }

  const target = editing;
  const editingAsset = target && target !== 'new' ? target : null;
  const kind = form.kind;
  const previewHeight = Number(form.baseHeight);

  return (
    <main className="admin">
      <header className="admin-head">
        <h1 className="admin-title">관리</h1>
        <div className="admin-actions">
          <button type="button" className="btn btn-primary" onClick={openNew} disabled={busy}>
            추가
          </button>
          <button type="button" className="btn" onClick={logout}>
            로그아웃
          </button>
        </div>
      </header>
      {message && <p className="admin-message" role="status">{message}</p>}

      {target && (
        <form className="admin-form admin-editor" onSubmit={submit}>
          <h2>{target === 'new' ? '새로 추가' : `${editingAsset!.name} 고치기`}</h2>

          <div className="admin-row">
            <label>
              종류
              <select value={kind} disabled={target !== 'new'} onChange={(e) => set('kind', e.target.value as Kind)}>
                <option value="object">오브젝트</option>
                <option value="background">배경</option>
              </select>
            </label>
            <label>
              아이디
              <input value={form.id} disabled={target !== 'new'} placeholder="cuckoo" onChange={(e) => set('id', e.target.value.trim())} />
              <span className="sub">영문 소문자, 숫자, 하이픈. 한 번 정하면 바꿀 수 없고, 지운 아이디는 다시 쓰지 않아요.</span>
            </label>
          </div>
          <div className="admin-row">
            <label>
              이름
              <input value={form.name} placeholder="뻐꾸기" onChange={(e) => set('name', e.target.value)} />
            </label>
            <label>
              순서
              <input type="number" step={1} value={form.sortOrder} onChange={(e) => set('sortOrder', e.target.value)} />
              <span className="sub">선택 창에 늘어서는 순서예요. 작은 수가 앞에 나와요. 사이에 끼우려면 15처럼 중간 숫자를 적으세요.</span>
            </label>
          </div>
          <div className="admin-row">
            <label>
              원본 자료의 제목
              <input value={form.sourceTitle} placeholder="속리산 뻐꾸기 소리" onChange={(e) => set('sourceTitle', e.target.value)} />
            </label>
            <label>
              원본 자료의 주소 (선택)
              <input type="url" value={form.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} />
            </label>
          </div>

          {editingAsset?.motion ? (
            <p className="admin-note">
              이 오브젝트는 치는 도구가 따로 움직여요. 그림과 도구의 움직임 값은 이 화면에서 바꿀 수 없어요. Claude에게 맡겨 주세요.
            </p>
          ) : (
            <label>
              그림 {target !== 'new' && '(바꿀 때만 고르세요)'}
              <input
                type="file"
                accept="image/png,image/webp,image/jpeg"
                multiple={kind === 'object'}
                onChange={(e) => set('images', Array.from(e.target.files ?? []))}
              />
              <span className="sub">
                {kind === 'background'
                  ? '한 장. 원본 PNG를 고르면 1920×1080 WebP로 바꿔 올려요.'
                  : '한 장 이상. 움직임 순서대로 고르세요(파일 이름 순서로 올라가요). 모든 장의 크기가 같아야 해요. 긴 변 768px WebP로 바꿔 올려요.'}
              </span>
              {form.images.length > 0 && <span className="sub">고른 그림: {form.images.map((f) => f.name).join(', ')}</span>}
            </label>
          )}
          {kind === 'object' && !editingAsset?.motion && (
            <p className="admin-note">
              여기서 추가하는 오브젝트는 올린 그림을 차례로 넘기는 방식으로 움직입니다. 당목이나 목탁채처럼 치는 도구가 따로 움직이는 오브젝트는 도구의 자리와 각도를 맞추는 작업이 필요해서 이 화면에서는 추가할 수 없습니다. Claude에게 맡겨 주세요.
            </p>
          )}
          {kind === 'object' && !editingAsset?.motion && (
            <label className="admin-check">
              <input type="checkbox" checked={form.continuous} onChange={(e) => set('continuous', e.target.checked)} />
              계속 이어지는 소리 (샘물처럼 쉬지 않고 나는 소리이면 켜세요. 배경처럼 끝과 처음을 이어 되풀이하고, 빠르기는 쓰지 않아요)
            </label>
          )}
          <label>
            소리 {target !== 'new' && '(바꿀 때만 고르세요)'}
            <input type="file" accept="audio/mpeg,.mp3" onChange={(e) => set('sound', e.target.files?.[0] ?? null)} />
            <span className="sub">
              {kind === 'background'
                ? '손질을 마친 MP3. 5분 안팎의 반복 구간, 8MB까지.'
                : form.continuous
                  ? '손질을 마친 MP3. 3~5분의 반복 구간, 8MB까지.'
                  : '손질을 마친 MP3. 한 번 울리는 조각, 500KB까지.'}
            </span>
          </label>

          {kind === 'object' && (
            <>
              <div className="admin-row">
                <label>
                  기본 크기
                  <input type="number" min={0.05} max={0.6} step={0.01} value={form.baseHeight} onChange={(e) => set('baseHeight', e.target.value)} />
                  <span className="sub">풍경 높이에 대한 그림 높이의 비율. 오른쪽 미리 보기를 보며 정하세요.</span>
                </label>
                <div className="admin-preview" aria-label="크기 미리 보기">
                  {(form.images[0] || editingAsset) && previewHeight > 0 && (
                    <PreviewImage file={form.images[0]} fallback={editingAsset ? fileUrl(editingAsset.image_paths[0]) : null} height={previewHeight} />
                  )}
                </div>
              </div>
              <div className="admin-row">
                {!form.continuous && (
                  <label>
                    빠르기 기본값 (초)
                    <input type="number" min={0.5} max={30} step={0.1} value={form.interval} onChange={(e) => set('interval', e.target.value)} />
                  </label>
                )}
                <label>
                  그림 넘기는 시간 (초)
                  <input type="number" min={0.05} max={2} step={0.01} value={form.frameSeconds} onChange={(e) => set('frameSeconds', e.target.value)} />
                </label>
              </div>
              {!form.continuous && (
                <label className="admin-check">
                  <input type="checkbox" checked={form.jitter} onChange={(e) => set('jitter', e.target.checked)} />
                  간격 흔들기 (새나 개구리처럼 살아 있는 것의 소리이면 켜세요)
                </label>
              )}
            </>
          )}

          <div className="admin-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {target === 'new' ? '올리기' : '저장'}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setEditing(null)}>
              취소
            </button>
          </div>
        </form>
      )}

      {(['background', 'object'] as const).map((k) => (
        <section key={k}>
          <h2 className="admin-group">{k === 'background' ? '배경' : '오브젝트'}</h2>
          <ul className="admin-list">
            {assets.filter((a) => a.kind === k).map((a) => (
              <li key={a.id} className={a.is_published ? '' : 'admin-hidden'}>
                {/* eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다 */}
                <img className={`admin-thumb admin-thumb-${k}`} src={fileUrl(a.image_paths[0])} alt="" loading="lazy" />
                <div className="admin-info">
                  <strong>{a.name}</strong>
                  <span className="sub">
                    {a.id} · 순서 {a.sort_order}
                    {a.motion ? ' · 치는 도구' : ''}
                    {a.is_published ? '' : ' · 숨김'}
                  </span>
                </div>
                <div className="admin-actions">
                  <button type="button" className="btn" disabled={busy} onClick={() => openEdit(a)}>
                    고치기
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => togglePublished(a)}>
                    {a.is_published ? '숨기기' : '보이기'}
                  </button>
                  <button type="button" className="btn btn-danger" disabled={busy} onClick={() => remove(a)}>
                    지우기
                  </button>
                </div>
              </li>
            ))}
            {assets.filter((a) => a.kind === k).length === 0 && <li className="sub">아직 없어요.</li>}
          </ul>
        </section>
      ))}
    </main>
  );
}

// 풍경(16:9) 위에 놓였을 때의 크기를 보여 준다.
function PreviewImage({ file, fallback, height }: { file?: File; fallback: string | null; height: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 고른 파일의 임시 주소를 만들고 치우는 일이라 효과에서 한다
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [file]);
  const src = file ? url : fallback;
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- 미리 보기용 임시 그림이다
  return <img src={src} alt="" style={{ height: `${Math.min(height, 1) * 100}%` }} />;
}
