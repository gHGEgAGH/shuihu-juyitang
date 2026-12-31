import { useEffect, useMemo, useRef, useState } from 'react';
import type { AccountMode, Faction, GameConfig, HeroDef } from '../engine/types.ts';
import {
  exportAccountCode,
  getAccountSummary,
  getStarterPreset,
  loadAccountState,
  RANDOM_LORD_NAMES,
  STARTER_FACTION_PRESETS,
  verifyPin,
  type AccountProfile,
  type AccountRegistry,
} from '../state/accounts.ts';
import { assetUrl, heroArtUrl } from './heroArt.ts';

interface LoginScreenProps {
  registry: AccountRegistry;
  config: GameConfig;
  heroes: ReadonlyArray<HeroDef>;
  totalStages: number;
  onEnterAccount: (account: AccountProfile) => void;
  onCreateAccount: (input: {
    name: string;
    faction: Faction;
    mode?: AccountMode;
    pin?: string;
  }) => { ok: boolean; error?: string };
  onRenameAccount: (accountId: string, newName: string) => { ok: boolean; error?: string };
  onDeleteAccount: (accountId: string) => void;
  onImportCode: (code: string) => { ok: boolean; error?: string };
}

function formatOfflineDuration(minutes: number): string {
  if (minutes < 1) return '刚刚在线';
  if (minutes < 60) return `已离线 ${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours < 24) return rem > 0 ? `已离线 ${hours}小时${rem}分` : `已离线 ${hours}小时`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `已离线 ${days}天${remH}小时` : `已离线 ${days}天`;
}

export default function LoginScreen({
  registry,
  config,
  heroes,
  totalStages,
  onEnterAccount,
  onCreateAccount,
  onRenameAccount,
  onDeleteAccount,
  onImportCode,
}: LoginScreenProps) {
  const [now, setNow] = useState(() => Date.now());
  const [showCreate, setShowCreate] = useState<boolean>(
    () => registry.accounts.length === 0,
  );
  const [lordName, setLordName] = useState<string>('');
  const [selectedFaction, setSelectedFaction] = useState<Faction>('步战');
  const [selectedMode, setSelectedMode] = useState<AccountMode>('normal');
  const [pin, setPin] = useState<string>('');
  const [pinPromptAcc, setPinPromptAcc] = useState<AccountProfile | null>(null);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [showImport, setShowImport] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>('');
  const [exportModal, setExportModal] = useState<{
    name: string;
    code: string;
  } | null>(null);

  const [renameTarget, setRenameTarget] = useState<AccountProfile | null>(null);
  const [renameInput, setRenameInput] = useState<string>('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [posterFailed, setPosterFailed] = useState<boolean>(false);
  const [linChongFailed, setLinChongFailed] = useState<boolean>(false);
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);
  const outerVideoRef = useRef<HTMLVideoElement | null>(null);
  const bannerVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    for (const el of [outerVideoRef.current, bannerVideoRef.current]) {
      if (!el) continue;
      el.muted = true;
      el.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const sortedAccounts = useMemo(() => {
    return [...registry.accounts].sort((a, b) => {
      if (a.id === registry.lastAccountId) return -1;
      if (b.id === registry.lastAccountId) return 1;
      return b.lastActiveAt - a.lastActiveAt;
    });
  }, [registry.accounts, registry.lastAccountId]);

  const summaries = useMemo(() => {
    return sortedAccounts.map((acc) =>
      getAccountSummary(acc, now, config, heroes),
    );
  }, [sortedAccounts, now, config, heroes]);

  const webmSrc = assetUrl('/art/bg/login_hall.webm');
  const mp4Src = assetUrl('/art/bg/login_hall.mp4');
  const posterSrc = assetUrl('/art/bg/login_hall_poster.webp');
  const linChongSrc = heroArtUrl('林冲');
  const avatarSrc = heroArtUrl('卢俊义');

  const handleRollName = () => {
    const pick =
      RANDOM_LORD_NAMES[Math.floor(Math.random() * RANDOM_LORD_NAMES.length)];
    setLordName(pick);
  };

  const handleSubmitCreate = () => {
    const res = onCreateAccount({
      name: lordName.trim() || (selectedMode === 'sandbox' ? '畅玩体验主' : '梁山新寨主'),
      faction: selectedFaction,
      mode: selectedMode,
      pin: pin.trim() || undefined,
    });
    if (!res.ok) {
      setToast(res.error ?? '创建失败');
      return;
    }
    setLordName('');
    setPin('');
    setShowCreate(false);
  };

  const handleQuickGuest = (mode: AccountMode = 'normal') => {
    const idx = registry.accounts.length + 1;
    const baseName = mode === 'sandbox' ? '畅玩体验客' : '江湖少侠';
    const res = onCreateAccount({
      name: idx === 1 ? baseName : `${baseName}${idx}`,
      faction: selectedFaction,
      mode,
    });
    if (!res.ok && res.error) setToast(res.error);
  };

  const handleCardEnter = (acc: AccountProfile) => {
    if (acc.pinHash) {
      setPinPromptAcc(acc);
      setPinInput('');
      setPinError(null);
      return;
    }
    onEnterAccount(acc);
  };

  const handleVerifyPin = () => {
    if (!pinPromptAcc) return;
    if (!verifyPin(pinInput, pinPromptAcc.pinHash)) {
      setPinError('口令不对，请重新输入');
      return;
    }
    const target = pinPromptAcc;
    setPinPromptAcc(null);
    setPinInput('');
    setPinError(null);
    onEnterAccount(target);
  };

  const handleExport = (acc: AccountProfile) => {
    const st = loadAccountState(acc, now);
    const code = exportAccountCode(acc, st);
    setExportModal({ name: acc.name, code });
  };

  const handleCopyExport = async () => {
    if (!exportModal) return;
    try {
      await navigator.clipboard.writeText(exportModal.code);
      setToast('存档码已复制到剪贴板');
    } catch {
      setToast('请长按或手动全选下方文本框复制');
    }
  };

  const handleSubmitImport = () => {
    const res = onImportCode(importText);
    if (!res.ok) {
      setToast(res.error ?? '导入失败');
      return;
    }
    setImportText('');
    setShowImport(false);
    setToast('存档码导入成功，已自动加入寨主名录！');
  };

  const handleConfirmRename = () => {
    if (!renameTarget) return;
    const res = onRenameAccount(renameTarget.id, renameInput);
    if (!res.ok) {
      setToast(res.error ?? '改名失败');
      return;
    }
    setRenameTarget(null);
    setRenameInput('');
    setToast('寨主名号已更新');
  };

  return (
    <div className="viewport-bg login-viewport-bg">
      {/* 方案 C：桌面端大屏外围同源虚化动态视频背景（VP9 WebM + H.264 MP4 双源兼容所有浏览器） */}
      <div className="login-outer-ambient" aria-hidden="true">
        {!posterFailed && (
          <img
            src={posterSrc}
            alt=""
            className="login-outer-video"
            onError={() => setPosterFailed(true)}
          />
        )}
        <video
          ref={outerVideoRef}
          className="login-outer-video login-video-overlay"
          poster={posterSrc}
          autoPlay
          loop
          muted
          playsInline
        >
          <source src={webmSrc} type="video/webm" />
          <source src={mp4Src} type="video/mp4" />
        </video>
        <div className="login-outer-scrim" />
      </div>

      <div className="app-frame login-frame">
        {/* 下半区林冲淡化卡牌氛围层（承接视频羽化下方） */}
        <div className="login-character-backdrop" aria-hidden="true">
          <div className="login-character-glow" />
          {!linChongFailed && linChongSrc && (
            <img
              src={linChongSrc}
              alt=""
              className="login-character-img"
              onError={() => setLinChongFailed(true)}
            />
          )}
          <div className="login-character-vignette" />
        </div>

        {/* 忠义堂 16:9 完整动态视频舞台（上景下融，保留牌匾/双火盆/替天行道大旗） */}
        <header className="login-hero-banner login-hero-video-stage">
          {!posterFailed && (
            <img
              src={posterSrc}
              alt=""
              aria-hidden="true"
              className="login-banner-video"
              onError={() => setPosterFailed(true)}
            />
          )}
          <video
            ref={bannerVideoRef}
            className="login-banner-video"
            poster={posterSrc}
            autoPlay
            loop
            muted
            playsInline
          >
            <source src={webmSrc} type="video/webm" />
            <source src={mp4Src} type="video/mp4" />
          </video>
          <div className="login-banner-scrim" aria-hidden="true" />
          <div className="login-banner-content">
            {!avatarFailed && avatarSrc ? (
              <div className="login-avatar-frame" aria-label="水浒·聚义堂游戏头像">
                <img
                  src={avatarSrc}
                  alt="玉麒麟·卢俊义"
                  className="login-avatar-img"
                  onError={() => setAvatarFailed(true)}
                />
              </div>
            ) : (
              <span className="login-seal">聚义</span>
            )}
            <h1 className="login-title">水浒 · 聚义堂</h1>
            <p className="login-subtitle">百八星宿 · 分寨开荒 · 离线自动闯关</p>
          </div>
        </header>

        <main className="login-main">
          {toast && <div className="formation-toast">{toast}</div>}

          {/* 已有寨主名录 */}
          {summaries.length > 0 && (
            <section className="paper-card login-section">
              <div className="card-title-row">
                <h3>🏯 寨主名录（{summaries.length}）</h3>
                <button
                  type="button"
                  className="btn-secondary login-mini-btn"
                  onClick={() => setShowCreate((prev) => !prev)}
                >
                  {showCreate ? '收起建寨' : '＋ 新立山头'}
                </button>
              </div>
              <p className="muted-small login-section-hint">
                每个寨主账号拥有独立进度与抽卡记录，离线期间自动挂机闯关并累积收益。
              </p>

              <div className="account-card-list">
                {summaries.map((s) => {
                  const preset = getStarterPreset(s.account.faction);
                  const isLast = s.account.id === registry.lastAccountId;
                  const isDeleting = deleteConfirmId === s.account.id;
                  return (
                    <div
                      key={s.account.id}
                      className={`account-card ${isLast ? 'account-card-last' : ''}`}
                      style={{ '--acc-accent': preset.accent } as React.CSSProperties}
                    >
                      <div className="account-card-top">
                        <div className="account-card-title-row">
                          <span className="account-faction-badge">
                            {s.account.faction}
                          </span>
                          {s.mode === 'sandbox' && (
                            <span className="account-sandbox-pill">体验服×5</span>
                          )}
                          <strong className="account-name">{s.account.name}</strong>
                          {s.account.pinHash && (
                            <span className="account-lock-icon" title="已设口令锁">
                              🔒
                            </span>
                          )}
                          {isLast && (
                            <span className="account-last-pill">上次登录</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn-primary account-enter-btn"
                          onClick={() => handleCardEnter(s.account)}
                        >
                          登堂入寨
                        </button>
                      </div>

                      <div className="account-card-stats">
                        <span>
                          进度{' '}
                          <strong>
                            {s.maxStage >= totalStages
                              ? '全通'
                              : `第 ${s.maxStage + 1} 关`}
                          </strong>
                        </span>
                        <span>
                          战力 <strong>{s.power.toLocaleString()}</strong>
                        </span>
                        <span>
                          好汉 <strong>{s.heroCount}</strong> 位
                        </span>
                        <span>
                          银两 <strong>{s.silver.toLocaleString()}</strong>
                        </span>
                        <span>
                          天书符 <strong>{s.talismans}</strong>
                        </span>
                      </div>

                      <div className="account-offline-bar">
                        <span>⏳ {formatOfflineDuration(s.offlineMinutes)}</span>
                        {s.estimatedPendingIdle > 0 ? (
                          <span className="account-pending-gold">
                            预计待领 +{s.estimatedPendingIdle.toLocaleString()} 两
                          </span>
                        ) : (
                          <span className="muted-small">进入后结算自动闯关</span>
                        )}
                      </div>

                      <div className="account-card-actions">
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => {
                            setRenameTarget(s.account);
                            setRenameInput(s.account.name);
                          }}
                        >
                          改名
                        </button>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => handleExport(s.account)}
                        >
                          导出存档码
                        </button>
                        {isDeleting ? (
                          <span className="account-del-confirm">
                            <button
                              type="button"
                              className="link-btn account-danger-link"
                              onClick={() => {
                                onDeleteAccount(s.account.id);
                                setDeleteConfirmId(null);
                                setToast(`已解散分寨「${s.account.name}」`);
                              }}
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => setDeleteConfirmId(null)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="link-btn account-danger-link"
                            onClick={() => setDeleteConfirmId(s.account.id)}
                          >
                            删除
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 新立山头（选模式 + 开局阵营流派） */}
          {showCreate && (
            <section className="paper-card login-section login-create-card">
              <div className="card-title-row">
                <h3>🚩 新立山头 · 模式与流派</h3>
                <div className="login-quick-btns">
                  <button
                    type="button"
                    className="btn-secondary login-mini-btn"
                    onClick={() => handleQuickGuest('normal')}
                  >
                    ⚡ 游客开荒
                  </button>
                  <button
                    type="button"
                    className="btn-gold login-mini-btn"
                    onClick={() => handleQuickGuest('sandbox')}
                  >
                    🚀 畅玩体验服
                  </button>
                </div>
              </div>

              <div className="login-field">
                <span className="login-label">选择游戏模式（双模式存档独立隔离）</span>
                <div className="mode-select-grid">
                  <button
                    type="button"
                    className={`mode-select-card ${selectedMode === 'normal' ? 'active' : ''}`}
                    onClick={() => setSelectedMode('normal')}
                  >
                    <div className="mode-select-head">
                      <strong>⚔️ 正常开荒服</strong>
                      <span className="mode-tag">推荐长玩</span>
                    </div>
                    <div className="mode-select-desc">
                      初始 1,200 两 + 10 天书符，前 5 关送 20 符，标准数值成长节奏
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`mode-select-card mode-select-sandbox ${
                      selectedMode === 'sandbox' ? 'active' : ''
                    }`}
                    onClick={() => setSelectedMode('sandbox')}
                  >
                    <div className="mode-select-head">
                      <strong>🚀 畅玩体验服</strong>
                      <span className="mode-tag mode-tag-sandbox">收益 ×5</span>
                    </div>
                    <div className="mode-select-desc">
                      初始 100,000 两 + 100 天书符 + 30 军令，10 分钟爽玩全系统
                    </div>
                  </button>
                </div>
              </div>

              <div className="login-field">
                <label className="login-label" htmlFor="lord-name-input">
                  寨主名号
                </label>
                <div className="login-input-row">
                  <input
                    id="lord-name-input"
                    type="text"
                    maxLength={14}
                    className="login-input"
                    placeholder="输入名号，如：景阳打虎客"
                    value={lordName}
                    onChange={(e) => setLordName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary login-dice-btn"
                    onClick={handleRollName}
                    title="随机江湖名号"
                  >
                    🎲 随机
                  </button>
                </div>
              </div>

              <div className="login-field">
                <span className="login-label">选择开局分寨（1 天罡主 C + 2 地煞挂件，前 5 关送 30 抽）</span>
                <div className="faction-preset-grid">
                  {STARTER_FACTION_PRESETS.map((p) => {
                    const active = selectedFaction === p.faction;
                    return (
                      <button
                        key={p.faction}
                        type="button"
                        className={`faction-preset-card ${active ? 'active' : ''}`}
                        style={{ '--preset-accent': p.accent } as React.CSSProperties}
                        onClick={() => setSelectedFaction(p.faction)}
                      >
                        <div className="faction-preset-head">
                          <span className="faction-preset-badge">{p.faction}</span>
                          <strong>{p.title}</strong>
                        </div>
                        <div className="faction-preset-heroes">
                          {p.heroNames.join(' · ')}
                        </div>
                        <div className="faction-preset-desc">{p.tagline}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="login-field">
                <label className="login-label" htmlFor="lord-pin-input">
                  4 位数字口令锁（可选，留空免密直进）
                </label>
                <input
                  id="lord-pin-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  className="login-input"
                  placeholder="可留空"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </div>

              <button
                type="button"
                className={`${selectedMode === 'sandbox' ? 'btn-gold' : 'btn-primary'} full-width login-submit-btn`}
                onClick={handleSubmitCreate}
              >
                {selectedMode === 'sandbox'
                  ? `🚀 开启「${selectedFaction}」畅玩体验服（×5 收益）`
                  : `🚩 立寨登堂，开启「${selectedFaction}」开荒霸业`}
              </button>
            </section>
          )}

          {/* 底部工具条：导入存档码 */}
          <div className="login-footer-bar">
            <button
              type="button"
              className="btn-secondary login-import-toggle"
              onClick={() => setShowImport((prev) => !prev)}
            >
              📥 {showImport ? '收起导入' : '导入存档码（跨设备搬家）'}
            </button>
            <span className="muted-small">
              纯前端本地独立多存档 · 无需联网
            </span>
          </div>

          {showImport && (
            <div className="paper-card login-import-box">
              <textarea
                className="login-textarea selectable-text"
                rows={3}
                placeholder="粘贴以 SHJY1: 开头的存档码..."
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
              />
              <button
                type="button"
                className="btn-primary full-width"
                disabled={!importText.trim()}
                onClick={handleSubmitImport}
              >
                导入为新寨主账号
              </button>
            </div>
          )}
        </main>

        {/* 口令验证弹窗 */}
        {pinPromptAcc && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="验证寨主口令"
            onClick={() => setPinPromptAcc(null)}
          >
            <div
              className="modal-card login-mini-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <h3>🔒 验明正身 · {pinPromptAcc.name}</h3>
              <p className="muted-small">请输入该分寨的 4 位数字口令</p>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                autoFocus
                className="login-input"
                placeholder="4 位数字口令"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setPinError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleVerifyPin();
                }}
              />
              {pinError && <div className="inline-warning">{pinError}</div>}
              <div className="login-modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPinPromptAcc(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleVerifyPin}
                >
                  进入分寨
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 改名弹窗 */}
        {renameTarget && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="修改寨主名号"
            onClick={() => setRenameTarget(null)}
          >
            <div
              className="modal-card login-mini-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <h3>修改寨主名号</h3>
              <input
                type="text"
                maxLength={14}
                autoFocus
                className="login-input"
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmRename();
                }}
              />
              <div className="login-modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setRenameTarget(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleConfirmRename}
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 导出存档码弹窗 */}
        {exportModal && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="导出存档码"
            onClick={() => setExportModal(null)}
          >
            <div
              className="modal-card login-mini-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <h3>📦 存档码 · {exportModal.name}</h3>
              <p className="muted-small">
                复制下方完整代码保存，在任意设备点击「导入存档码」即可恢复全部进度。
              </p>
              <textarea
                readOnly
                rows={4}
                className="login-textarea selectable-text"
                value={exportModal.code}
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="login-modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setExportModal(null)}
                >
                  关闭
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleCopyExport}
                >
                  一键复制
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
