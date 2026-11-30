import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Asset } from './types';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export const BUCKET = 'asmr';

let client: SupabaseClient | null = null;

// 공개용 열쇠만 쓴다. 할 수 있는 일은 Supabase 의 읽기·쓰기 규칙이 정한다.
export function getSupabase(): SupabaseClient {
  if (!url || !key) throw new Error('Supabase 설정이 없습니다.');
  if (!client) client = createClient(url, key);
  return client;
}

// 저장소 경로를 누구나 읽을 수 있는 파일 주소로 바꾼다.
export function fileUrl(path: string): string {
  return `${url}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

const COLUMNS =
  'id, kind, name, source_title, source_url, image_paths, sound_path, base_height, default_interval, jitter, frame_seconds, continuous, motion, sort_order, is_published';

// 목록을 종류와 순서대로 읽는다. includeHidden 은 관리 화면에서만 쓴다(관리자가 아니면 어차피 공개된 줄만 온다).
export async function fetchAssets(includeHidden = false): Promise<Asset[]> {
  let query = getSupabase().from('assets').select(COLUMNS);
  if (!includeHidden) query = query.eq('is_published', true);
  const { data, error } = await query
    .order('kind', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    ...row,
    base_height: row.base_height === null ? null : Number(row.base_height),
    default_interval: row.default_interval === null ? null : Number(row.default_interval),
    frame_seconds: Number(row.frame_seconds),
  })) as Asset[];
}
