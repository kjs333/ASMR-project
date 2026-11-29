'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getEngine } from '@/lib/audio';
import { emptyScene, loadScene, newObject, saveScene } from '@/lib/scene';
import { fetchAssets } from '@/lib/supabase';
import { LIMITS, type Asset, type Scene, type SceneBackground, type SceneObject, type Selection } from '@/lib/types';
import { Slider } from './controls';
import DetailPanel from './DetailPanel';
import { IconSpeaker } from './icons';
import SelectPanel from './SelectPanel';
import Stage from './Stage';
import './studio.css';

type Tab = 'select' | 'detail';

// 보기 화면과 편집 모드. 이 구성 요소는 브라우저에서만 그린다(저장한 풍경이 브라우저에 있기 때문이다).
export default function Studio() {
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<Scene | null>(() => loadScene());
  const [draft, setDraft] = useState<Scene | null>(null); // 편집 중인 풍경. null 이면 보기 화면이다
  const [selected, setSelected] = useState<Selection>(null);
  const [playing, setPlaying] = useState(false);
  const [tab, setTab] = useState<Tab>('select');
  const [volumeOpen, setVolumeOpen] = useState(false); // 좁은 화면에서 전체 음량 막대를 펼쳤는지

  const editing = draft !== null;
  const scene = draft ?? saved;
  const assetMap = useMemo(() => new Map((assets ?? []).map((a) => [a.id, a])), [assets]);

  // 목록은 사이트가 열릴 때마다 Supabase 에서 읽는다.
  useEffect(() => {
    let alive = true;
    fetchAssets().then(
      (list) => {
        if (alive) setAssets(list);
      },
      (err) => {
        console.warn('목록을 읽지 못했습니다:', err);
        if (alive) setLoadFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  // 풍경이 바뀔 때마다 소리를 맞춘다.
  useEffect(() => {
    getEngine().sync(scene, assetMap, playing);
  }, [scene, assetMap, playing]);

  useEffect(() => () => getEngine().stop(), []);

  // 저장하지 않은 내용이 있을 때 페이지를 떠나려 하면 브라우저의 경고 창을 띄운다.
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(saved ?? emptyScene());
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const togglePlay = useCallback(() => {
    getEngine().unlock();
    setPlaying((p) => !p);
  }, []);

  const startEdit = () => {
    getEngine().unlock();
    setDraft(structuredClone(saved ?? emptyScene()));
    setSelected(null);
    setTab('select');
    setPlaying(true); // 편집 모드에서는 소리가 항상 난다
  };

  const save = () => {
    if (!draft) return;
    saveScene(draft);
    setSaved(draft);
    setDraft(null);
    setSelected(null);
  };

  const cancel = () => {
    setDraft(null);
    setSelected(null);
  };

  const select = useCallback((s: Selection) => {
    setSelected(s);
    if (s) setTab('detail'); // 좁은 화면에서는 그림을 누르면 디테일 탭으로 넘어간다
  }, []);

  const setMasterVolume = (masterVolume: number) => {
    if (draft) setDraft({ ...draft, masterVolume });
    else if (saved) {
      const next = { ...saved, masterVolume };
      setSaved(next);
      saveScene(next); // 보기 화면에서 바꾼 전체 음량은 바로 저장한다
    }
  };

  const changeObject = useCallback((key: string, patch: Partial<SceneObject>) => {
    setDraft((d) => (d ? { ...d, objects: d.objects.map((o) => (o.key === key ? { ...o, ...patch } : o)) } : d));
  }, []);

  const removeObject = useCallback((key: string) => {
    setDraft((d) => (d ? { ...d, objects: d.objects.filter((o) => o.key !== key) } : d));
    setSelected((s) => (s?.type === 'object' && s.key === key ? null : s));
  }, []);

  const changeBackground = (background: SceneBackground) => {
    setDraft((d) => (d ? { ...d, background } : d));
  };

  const pickBackground = (asset: Asset) => {
    if (!draft) return;
    const prev = draft.background;
    changeBackground({ type: 'image', assetId: asset.id, volume: prev.type === 'image' ? prev.volume : 0.7 });
    select({ type: 'background' });
  };

  const pickColor = () => {
    if (!draft) return;
    if (draft.background.type !== 'color') changeBackground({ type: 'color', color: null });
    select({ type: 'background' });
  };

  const addObject = (asset: Asset) => {
    if (!draft || draft.objects.length >= LIMITS.maxObjects) return;
    const o = newObject(asset, draft.objects.length);
    setDraft({ ...draft, objects: [...draft.objects, o] });
    select({ type: 'object', key: o.key });
  };

  // Delete 키로 선택한 오브젝트를 지운다.
  useEffect(() => {
    if (!editing || selected?.type !== 'object') return;
    const key = selected.key;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeObject(key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, selected, removeObject]);

  const showVolume = editing || (playing && saved !== null);
  const showHint = !editing && !playing && saved !== null;

  return (
    <div className={`app${editing ? ' app-editing' : ''}`}>
      <header className="topbar">
        <h1 className="title">자연의 소리 ASMR</h1>
        <div className="topbar-right">
          {showVolume && scene && (
            <div className={`master${volumeOpen ? ' master-open' : ''}`}>
              <button
                type="button"
                className="master-icon"
                aria-label="전체 음량"
                aria-expanded={volumeOpen}
                onClick={() => setVolumeOpen((v) => !v)}
              >
                <IconSpeaker muted={scene.masterVolume === 0} />
              </button>
              <Slider label="전체 음량" hideLabel value={scene.masterVolume} onChange={setMasterVolume} className="master-slider" />
            </div>
          )}
          {showHint && <p className="sub hint">풍경을 누르면 소리가 나요</p>}
          {editing ? (
            <>
              <button type="button" className="btn" onClick={cancel}>
                취소
              </button>
              <button type="button" className="btn btn-primary" onClick={save}>
                저장
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={startEdit} disabled={assets === null}>
              편집
            </button>
          )}
        </div>
      </header>

      <main className="workspace">
        <aside className="panel panel-select" aria-label="선택" aria-hidden={!editing}>
          {editing && assets && draft && (
            <>
              <h2 className="panel-title">선택</h2>
              <SelectPanel assets={assets} scene={draft} onPickBackground={pickBackground} onPickColor={pickColor} onAddObject={addObject} />
            </>
          )}
        </aside>

        <div
          className="stage-area"
          onPointerDown={(e) => {
            if (editing && e.target === e.currentTarget) setSelected(null);
          }}
        >
          {loadFailed ? (
            <div className="load-message">
              <p>목록을 불러오지 못했어요</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLoadFailed(false);
                  setAttempt((n) => n + 1);
                }}
              >
                다시 시도
              </button>
            </div>
          ) : (
            <Stage
              scene={scene}
              assets={assetMap}
              editing={editing}
              selected={selected}
              onSelect={select}
              onChangeObject={changeObject}
              onRemoveObject={removeObject}
              onTogglePlay={togglePlay}
            />
          )}
          {!scene && !loadFailed && (
            // 안내 문구의 오른쪽 위에서 시작해 편집 버튼 아래까지 휘어 올라가는 화살표.
            // 곡선은 화면 크기에 맞춰 늘이고, 화살촉은 찌그러지지 않게 따로 그린다.
            <div className="guide-arrow" aria-hidden="true">
              <svg className="guide-curve" viewBox="0 0 200 120" preserveAspectRatio="none">
                <path d="M2 118 C 80 116, 198 96, 198 4" />
              </svg>
              <svg className="guide-head" width="16" height="11" viewBox="0 0 16 11">
                <path d="M1.5 9.5 L8 1.5 L14.5 9.5" />
              </svg>
            </div>
          )}
        </div>

        <aside className="panel panel-detail" aria-label="디테일" aria-hidden={!editing}>
          {editing && draft && (
            <>
              <h2 className="panel-title">디테일</h2>
              <DetailPanel
                scene={draft}
                assets={assetMap}
                selected={selected}
                onChangeBackground={changeBackground}
                onChangeObject={changeObject}
                onRemoveObject={removeObject}
              />
            </>
          )}
        </aside>

        {/* 좁은 화면: 선택 창과 디테일 창을 아래쪽 한 창의 탭으로 보여 준다. */}
        {editing && assets && draft && (
          <section className="sheet" aria-label="편집">
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'select'} onClick={() => setTab('select')}>
                선택
              </button>
              <button type="button" role="tab" aria-selected={tab === 'detail'} onClick={() => setTab('detail')}>
                디테일
              </button>
            </div>
            {tab === 'select' ? (
              <SelectPanel assets={assets} scene={draft} onPickBackground={pickBackground} onPickColor={pickColor} onAddObject={addObject} />
            ) : (
              <DetailPanel
                scene={draft}
                assets={assetMap}
                selected={selected}
                onChangeBackground={changeBackground}
                onChangeObject={changeObject}
                onRemoveObject={removeObject}
              />
            )}
          </section>
        )}
      </main>

      {!editing && <footer className="credit sub">소리: 국립공원공단 (공공누리 제1유형)</footer>}
    </div>
  );
}
