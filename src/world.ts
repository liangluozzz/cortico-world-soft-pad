/**
 * 桌宠软垫（soft-pad）世界插件。
 *
 * - 通过注释标记块注入到 cortico-world-desktop-pet（不整文件覆盖，兼容 pet-moves）。
 * - 将软垫设置持久化在 <dataDir>/soft-pad/pad.json（UTF-8 无 BOM），桌宠 world.ts
 *   在 snapshot() 里读取并通过 150ms 轮询自动广播热更新。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE_PATCH_SPECS,
  SOFT_PAD_ASSET_FILES,
  applyPatchesToText,
  inspectPatchedText,
  removePatchesFromText,
  type FilePatchInspection,
} from './patches.ts';

export const SOFT_PAD_ID = 'soft-pad';
export const SUPPORTED_DESKTOP_PET = ['0.2.0'] as const;

export interface SoftPadPluginConfig {
  /** 桌面宠物包根目录；留空自动按 Coo 安装路径推导。 */
  targetRoot: string;
  /** 软垫配置 JSON 路径；留空 = <dataDir>/soft-pad/pad.json。 */
  padFile: string;
  /** Coo 控制台端口（保留字段，方便拓展）。 */
  cooPort: number;
  /** 桌面宠物页面服务端口（用于探测状态）。 */
  petPort: number;
  /** 启动时若检测到标记块缺失是否自动补回。 */
  autoApply: boolean;
}

export function SOFT_PAD_PLUGIN_DEFAULTS(): SoftPadPluginConfig {
  return {
    targetRoot: '',
    padFile: '',
    cooPort: 17788,
    petPort: 7797,
    autoApply: false,
  };
}

export interface SoftPadState {
  on: boolean;
  /** 中心横向比例（0–1，兼容回退与预览 tab）。 */
  x: number;
  /** 物理踩踏顶面纵向比例（0–1，兼容回退与预览 tab）。 */
  y: number;
  /** 宽度占舞台宽比例（0.04–0.95，兼容旧配置）。 */
  w: number;
  /** 高度占舞台高比例（0.02–0.6，兼容旧配置）。 */
  h: number | null;
  /** 固定宽度（CSS/DIP 像素，80–1200），横屏与竖屏尺寸完全一致。 */
  widthPx: number;
  /** 固定高度（CSS/DIP 像素，24–600），null = 按 widthPx × 0.37 自动。 */
  heightPx: number | null;
  /** 虚拟桌面全局中心 X（DIP，可为负数），锁定后不随宠物切屏瞬移。 */
  screenX: number | null;
  /** 虚拟桌面全局顶面 Y（DIP，可为负数）。 */
  screenY: number | null;
  /** 锁定位置（防误拖）。 */
  locked: boolean;
  /** 常驻显示悬浮小侧栏（false = 悬停软垫时出现）。 */
  pinBar: boolean;
  /** 十六进制颜色。 */
  color: string;
  /** 不透明度（0.1–1）。 */
  opacity: number;
  /** web/ 下的透明灰阶底图文件名，或 'none' 使用纯 CSS 软垫。 */
  image: string;
  /** 丢到软垫软着陆时是否发一条 touch { kind: 'pad' } 给 Coo。 */
  notifyCoo: boolean;
  /** 弹力床模式：开启后从越高处落下弹得越高，像落在软床上一样连弹几下后停稳。 */
  bounce: boolean;
  /** 弹力系数（0.35–0.85），越大弹得越高。 */
  bounceStrength: number;
  /** 闲逛时是否偶尔主动蹦到软垫上玩耍。 */
  autoPlay: boolean;
  /** 自己蹦上去玩的频率：'low' 偶尔 / 'mid' 适中 / 'high' 爱玩。 */
  autoPlayFreq: 'low' | 'mid' | 'high';
  /** 弹砖块 / 拍飞整活模式：拖动软垫往上拍即可把桌宠弹飞，撞顶与左右墙反弹。 */
  paddleMode: boolean;
  /** 递增序号：面板点击「放到她脚下」时递增，让桌宠页面把软垫搬到宠物当前屏脚下。 */
  placeAtPetSeq: number;
}

export function SOFT_PAD_DEFAULTS(): SoftPadState {
  return {
    on: true,
    x: 0.5,
    y: 0.91,
    w: 0.16,
    h: null,
    widthPx: 380,
    heightPx: null,
    screenX: null,
    screenY: null,
    locked: false,
    pinBar: false,
    color: '#8fd3ff',
    opacity: 1,
    image: 'softpad.png',
    notifyCoo: true,
    bounce: true,
    bounceStrength: 0.62,
    autoPlay: true,
    autoPlayFreq: 'mid',
    paddleMode: false,
    placeAtPetSeq: 0,
  };
}

export const PAD_COLOR_PRESETS = [
  { id: 'sky', name: '海雾蓝', hex: '#8fd3ff' },
  { id: 'sakura', name: '樱花粉', hex: '#ffb3c6' },
  { id: 'cream', name: '奶油白', hex: '#fff4e0' },
  { id: 'mint', name: '薄荷绿', hex: '#8ce6c8' },
  { id: 'apricot', name: '暖杏黄', hex: '#ffd58a' },
  { id: 'lavender', name: '薰衣草', hex: '#c8b6ff' },
  { id: 'caramel', name: '焦糖棕', hex: '#d4a373' },
  { id: 'slate', name: '深海灰', hex: '#6c7a89' },
] as const;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'assets');

interface Loggerish {
  info?: (t: string, ...a: unknown[]) => void;
  warn?: (t: string, ...a: unknown[]) => void;
}

interface PatchManifest {
  at: string;
  targetRoot: string;
  backupDir: string;
  files: string[];
  assets: { path: string; existed: boolean }[];
}

const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
const IMG_RE = /^[a-zA-Z0-9._-]+\.(png|webp|svg|jpg|jpeg)$/i;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function round(v: number, digits = 3): number {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
}

export function normalizePadState(raw: Record<string, unknown>, base: SoftPadState = SOFT_PAD_DEFAULTS()): SoftPadState {
  const out: SoftPadState = { ...base };
  if (typeof raw.on === 'boolean') out.on = raw.on;
  if (typeof raw.locked === 'boolean') out.locked = raw.locked;
  if (typeof raw.pinBar === 'boolean') out.pinBar = raw.pinBar;
  if (raw.x !== undefined && Number.isFinite(Number(raw.x))) out.x = round(clamp(Number(raw.x), 0, 1));
  if (raw.y !== undefined && Number.isFinite(Number(raw.y))) out.y = round(clamp(Number(raw.y), 0.05, 0.99));
  if (raw.w !== undefined && Number.isFinite(Number(raw.w))) out.w = round(clamp(Number(raw.w), 0.04, 0.95));
  if (raw.h === null || raw.h === '' || raw.h === 0) {
    out.h = null;
  } else if (raw.h !== undefined && Number.isFinite(Number(raw.h))) {
    out.h = round(clamp(Number(raw.h), 0.02, 0.6));
  }
  if (raw.widthPx !== undefined && Number.isFinite(Number(raw.widthPx))) {
    out.widthPx = Math.round(clamp(Number(raw.widthPx), 80, 1200));
  }
  if (raw.heightPx === null || raw.heightPx === '' || raw.heightPx === 0) {
    out.heightPx = null;
  } else if (raw.heightPx !== undefined && Number.isFinite(Number(raw.heightPx))) {
    out.heightPx = Math.round(clamp(Number(raw.heightPx), 24, 600));
  }
  if (raw.screenX === null) out.screenX = null;
  else if (raw.screenX !== undefined && Number.isFinite(Number(raw.screenX))) out.screenX = Math.round(Number(raw.screenX));
  if (raw.screenY === null) out.screenY = null;
  else if (raw.screenY !== undefined && Number.isFinite(Number(raw.screenY))) out.screenY = Math.round(Number(raw.screenY));
  if (raw.placeAtPetSeq !== undefined && Number.isFinite(Number(raw.placeAtPetSeq))) {
    out.placeAtPetSeq = Math.max(0, Math.round(Number(raw.placeAtPetSeq)));
  }
  if (typeof raw.color === 'string') {
    const c = raw.color.trim();
    const norm = c.startsWith('#') ? c : `#${c}`;
    if (HEX_RE.test(norm)) out.color = norm.toLowerCase();
  }
  if (raw.opacity !== undefined && Number.isFinite(Number(raw.opacity))) {
    out.opacity = round(clamp(Number(raw.opacity), 0.1, 1), 2);
  }
  if (typeof raw.image === 'string') {
    const im = raw.image.trim();
    if (im === 'none') out.image = 'none';
    else if (IMG_RE.test(im)) out.image = im;
  }
  if (typeof raw.notifyCoo === 'boolean') out.notifyCoo = raw.notifyCoo;
  if (typeof raw.bounce === 'boolean') out.bounce = raw.bounce;
  if (raw.bounceStrength !== undefined && Number.isFinite(Number(raw.bounceStrength))) {
    out.bounceStrength = round(clamp(Number(raw.bounceStrength), 0.35, 0.85), 2);
  }
  if (typeof raw.autoPlay === 'boolean') out.autoPlay = raw.autoPlay;
  if (raw.autoPlayFreq === 'low' || raw.autoPlayFreq === 'mid' || raw.autoPlayFreq === 'high') out.autoPlayFreq = raw.autoPlayFreq;
  if (typeof raw.paddleMode === 'boolean') out.paddleMode = raw.paddleMode;
  return out;
}

export class SoftPadWorld {
  readonly id = SOFT_PAD_ID;
  readonly label = '桌宠软垫';
  private readonly cfgRef: Partial<SoftPadPluginConfig>;
  private readonly dataDir: string;
  private readonly log: Loggerish;

  constructor(opts: { cfg?: Partial<SoftPadPluginConfig>; dataDir: string; log?: Loggerish }) {
    this.cfgRef = opts.cfg ?? {};
    this.dataDir = opts.dataDir;
    this.log = opts.log ?? {};
  }

  private get cfg(): SoftPadPluginConfig {
    return { ...SOFT_PAD_PLUGIN_DEFAULTS(), ...cleanPluginCfg(this.cfgRef) };
  }

  private stateDir(): string {
    return join(this.dataDir, 'soft-pad');
  }

  padFilePath(): string {
    const custom = this.cfg.padFile.trim();
    return custom || join(this.stateDir(), 'pad.json');
  }

  private manifestPath(): string {
    return join(this.stateDir(), 'manifest.json');
  }

  targetRoot(): string {
    const custom = this.cfg.targetRoot.trim();
    if (custom) return custom;
    return join(dirname(process.execPath), 'resources', 'app', 'node_modules', 'cortico-world-desktop-pet');
  }

  private readVersion(root: string): string {
    try {
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version?: string };
      return String(pkg.version ?? '');
    } catch {
      return '';
    }
  }

  webUi(): unknown {
    const K = `worlds.${SOFT_PAD_ID}`;
    return {
      label: this.label,
      config: [{
        id: `world:${SOFT_PAD_ID}`,
        owner: `world:${SOFT_PAD_ID}`,
        schema: {
          type: 'object',
          title: this.label,
          description: '给桌宠脚下加一层可调位置、大小、颜色与透明度的软垫。标记块注入，不覆盖 pet-moves。',
          properties: {
            [`${K}.targetRoot`]: {
              type: 'string',
              title: '桌面宠物目录',
              description: '留空自动推断（Coo 安装目录/resources/app/node_modules/cortico-world-desktop-pet）。',
              'x-hot': true,
            },
            [`${K}.padFile`]: {
              type: 'string',
              title: '软垫配置文件',
              description: '留空使用 <dataDir>/soft-pad/pad.json（UTF-8 无 BOM）。',
              'x-hot': true,
            },
            [`${K}.cooPort`]: {
              type: 'number',
              title: 'Coo 控制台端口',
              description: '默认 17788。',
              minimum: 1024,
              maximum: 65535,
              'x-hot': true,
            },
            [`${K}.petPort`]: {
              type: 'number',
              title: '桌面宠物端口',
              description: '默认 7797。',
              minimum: 1024,
              maximum: 65535,
              'x-hot': true,
            },
            [`${K}.autoApply`]: {
              type: 'boolean',
              title: '启动时自动补回补丁',
              description: '开启后，每次 Coo 启动若检测到标记块缺失就自动补回（不覆盖其他插件）。',
              'x-hot': true,
            },
          },
        },
      }],
      panels: [
        {
          id: 'pad',
          title: '桌宠软垫',
          description: '开关软垫、调颜色与位置、管理标记块补丁状态（兼容 pet-moves）。',
          getMethods: ['status', 'get'],
        },
      ],
      invoke: (panel: string, method: string, args?: readonly unknown[]) => this.invoke(panel, method, args),
    };
  }

  async invoke(panel: string, method: string, args?: readonly unknown[]): Promise<unknown> {
    if (panel !== 'pad' && panel !== SOFT_PAD_ID) throw new Error('未知面板：' + panel);
    const raw = args as unknown;
    const a = (Array.isArray(raw)
      ? raw
      : Array.isArray((raw as { args?: unknown[] } | null)?.args)
        ? (raw as { args?: unknown[] }).args
        : []) as unknown[];
    const firstObj = () => {
      const first = a[0];
      if (first && typeof first === 'object' && !Array.isArray(first)) return first as Record<string, unknown>;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const inner = (raw as { args?: unknown }).args;
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) return inner as Record<string, unknown>;
      }
      return {};
    };
    switch (method) {
      case 'status': return this.status();
      case 'get': return this.getPad();
      case 'set': return this.setPad(firstObj());
      case 'reset': return this.resetPad();
      case 'placeUnderPet': {
        const cur = this.getPad().pad;
        return this.setPad({
          on: true,
          placeAtPetSeq: (cur.placeAtPetSeq || 0) + 1,
        });
      }
      case 'apply': return this.apply({ force: a[0] === true });
      case 'restore': return this.restore();
      default: throw new Error('未知方法：' + method);
    }
  }

  async start(): Promise<void> {
    // 若 pad.json 还不存在，初始化一份默认文件（不打扰已存在配置）
    if (!existsSync(this.padFilePath())) {
      try {
        this.writePadFile(SOFT_PAD_DEFAULTS());
      } catch (err) {
        this.log.warn?.('桌宠软垫：初始化默认 pad.json 失败：' + (err as Error).message);
      }
    }
    if (this.cfg.autoApply) {
      try {
        const st = this.status();
        if (!st.allReady) {
          const r = this.apply({ force: false });
          if (r.changed.length || r.assetsChanged.length) {
            this.log.info?.(`桌宠软垫：启动时自动补回 ${r.changed.length} 个文件${r.needsCooRestart ? '（需重启 Coo 生效）' : '（刷新桌宠页面生效）'}`);
          }
        }
      } catch (err) {
        this.log.warn?.('桌宠软垫：自动补回失败：' + (err as Error).message);
      }
    }
  }

  async stop(): Promise<void> { /* 不持有后台服务 */ }

  envPromptVars(): Record<string, string> { return {}; }

  envPrompt(): string {
    return [
      '桌宠脚下可以放一块「软垫」（由「桌宠软垫」world 提供）。把你拎起来丢在软垫上时你会软着陆（压扁回弹、开心一笑、不摔晕），丢在垫子外照常。',
      '主人想开/关软垫、挪位置、调大小或换颜色时，可调用 soft_pad_set；想看状态或补丁是否齐全时，调用 soft_pad_status。',
      '不要主动提这个插件，除非主人问起或聊到软垫。',
    ].join('');
  }

  /* -------------------- 软垫配置（pad.json） -------------------- */

  private writePadFile(state: SoftPadState): void {
    const file = this.padFilePath();
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    const json = JSON.stringify(state, null, 2) + '\n';
    writeFileSync(tmp, json, 'utf8');
    renameSync(tmp, file);
  }

  getPad(): { ok: boolean; path: string; exists: boolean; pad: SoftPadState; presets: typeof PAD_COLOR_PRESETS } {
    const file = this.padFilePath();
    const exists = existsSync(file);
    let pad = SOFT_PAD_DEFAULTS();
    if (exists) {
      try {
        const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          pad = normalizePadState(raw as Record<string, unknown>, pad);
        }
      } catch { /* 损坏时回退默认值 */ }
    }
    return { ok: true, path: file, exists, pad, presets: PAD_COLOR_PRESETS };
  }

  setPad(patch: Record<string, unknown>): { ok: boolean; path: string; pad: SoftPadState } {
    const current = this.getPad().pad;
    const next = normalizePadState(patch, current);
    this.writePadFile(next);
    this.log.info?.(`桌宠软垫：配置已更新 ${JSON.stringify(next)}`);
    return { ok: true, path: this.padFilePath(), pad: next };
  }

  resetPad(): { ok: boolean; path: string; pad: SoftPadState } {
    const next = SOFT_PAD_DEFAULTS();
    this.writePadFile(next);
    this.log.info?.('桌宠软垫：已恢复默认软垫配置');
    return { ok: true, path: this.padFilePath(), pad: next };
  }

  /* -------------------- 标记块注入 / 检查 / 摘除 -------------------- */

  private readManifest(): PatchManifest | null {
    try {
      const m = JSON.parse(readFileSync(this.manifestPath(), 'utf8')) as PatchManifest;
      return m && typeof m === 'object' && Array.isArray(m.files) ? m : null;
    } catch {
      return null;
    }
  }

  status(): {
    ok: boolean;
    targetRoot: string;
    targetExists: boolean;
    version: string;
    supported: boolean;
    supportedList: readonly string[];
    appliedCount: number;
    total: number;
    allReady: boolean;
    needsCooRestart: boolean;
    lastApply: string | null;
    padPath: string;
    files: FilePatchInspection[];
    assets: { path: string; asset: boolean; target: boolean; same: boolean; assetBytes: number; targetBytes: number }[];
  } {
    const root = this.targetRoot();
    const version = this.readVersion(root);
    const files: FilePatchInspection[] = FILE_PATCH_SPECS.map((spec) => {
      const full = join(root, spec.path);
      if (!existsSync(full)) {
        return {
          path: spec.path,
          exists: false,
          applied: false,
          missingCount: spec.blocks.length,
          outdatedCount: 0,
          duplicateCount: 0,
          needsCooRestart: spec.needsCooRestart,
          blocks: spec.blocks.map((b) => ({ id: b.id, state: 'missing' as const })),
        };
      }
      const text = readFileSync(full, 'utf8');
      return inspectPatchedText(spec, text);
    });
    const assets = SOFT_PAD_ASSET_FILES.map((rel) => {
      const src = join(ASSETS, rel);
      const dst = join(root, rel);
      const asset = existsSync(src);
      const target = existsSync(dst);
      const assetBytes = asset ? statSync(src).size : 0;
      const targetBytes = target ? statSync(dst).size : 0;
      let same = false;
      if (asset && target) {
        try { same = readFileSync(src).equals(readFileSync(dst)); } catch { same = false; }
      }
      return { path: rel, asset, target, same, assetBytes, targetBytes };
    });
    const total = files.length + assets.length;
    const appliedCount = files.filter((f) => f.applied).length + assets.filter((a) => a.same).length;
    return {
      ok: true,
      targetRoot: root,
      targetExists: existsSync(root),
      version,
      supported: (SUPPORTED_DESKTOP_PET as readonly string[]).includes(version),
      supportedList: SUPPORTED_DESKTOP_PET,
      appliedCount,
      total,
      allReady: appliedCount === total,
      needsCooRestart: files.some((f) => !f.applied && f.needsCooRestart),
      lastApply: this.readManifest()?.at ?? null,
      padPath: this.padFilePath(),
      files,
      assets,
    };
  }

  apply(opts: { force: boolean }): {
    ok: boolean;
    changed: string[];
    skipped: string[];
    assetsChanged: string[];
    backupDir: string | null;
    needsCooRestart: boolean;
    version: string;
  } {
    const root = this.targetRoot();
    if (!existsSync(root)) throw new Error('找不到桌面宠物目录：' + root);
    const version = this.readVersion(root);
    if (!(SUPPORTED_DESKTOP_PET as readonly string[]).includes(version) && !opts.force) {
      throw new Error(`桌面宠物版本是 ${version || '未知'}，软垫只验证过 ${SUPPORTED_DESKTOP_PET.join('、')}；确认要尝试请点「强制应用」。`);
    }

    // 先在内存完成全部预检，确保任一锚点找不到时一个文件都不写！
    const planned: { path: string; full: string; original: string; next: string; needsCooRestart: boolean }[] = [];
    const skipped: string[] = [];
    for (const spec of FILE_PATCH_SPECS) {
      const full = join(root, spec.path);
      if (!existsSync(full)) throw new Error(`桌面宠物缺少文件：${spec.path}`);
      const original = readFileSync(full, 'utf8');
      const res = applyPatchesToText(spec, original);
      if (!res.changed) {
        skipped.push(spec.path);
      } else {
        planned.push({ path: spec.path, full, original, next: res.text, needsCooRestart: spec.needsCooRestart });
      }
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = join(this.stateDir(), 'backups', stamp);
    let madeBackup = false;
    const changed: string[] = [];
    let needsCooRestart = false;

    for (const item of planned) {
      if (!madeBackup) { mkdirSync(backupDir, { recursive: true }); madeBackup = true; }
      const bak = join(backupDir, item.path);
      mkdirSync(dirname(bak), { recursive: true });
      copyFileSync(item.full, bak);
      writeFileSync(item.full, item.next, 'utf8');
      changed.push(item.path);
      if (item.needsCooRestart) needsCooRestart = true;
    }

    const prevManifest = this.readManifest();
    const assetRecords: { path: string; existed: boolean }[] = [];
    const assetsChanged: string[] = [];
    for (const rel of SOFT_PAD_ASSET_FILES) {
      const src = join(ASSETS, rel);
      const dst = join(root, rel);
      const prevExisted = prevManifest?.assets?.find((a) => a.path === rel)?.existed;
      const existedNow = existsSync(dst);
      if (!existsSync(src)) {
        skipped.push(`${rel}（包内缺失）`);
        continue;
      }
      const same = existedNow && readFileSync(src).equals(readFileSync(dst));
      if (!same) {
        mkdirSync(dirname(dst), { recursive: true });
        if (existedNow) {
          if (!madeBackup) { mkdirSync(backupDir, { recursive: true }); madeBackup = true; }
          const bak = join(backupDir, rel);
          mkdirSync(dirname(bak), { recursive: true });
          copyFileSync(dst, bak);
        }
        copyFileSync(src, dst);
        assetsChanged.push(rel);
      } else {
        skipped.push(rel);
      }
      assetRecords.push({ path: rel, existed: prevExisted ?? (existedNow && !same) });
    }

    // 只记录本次或先前已注入的文件，restore 永远按标记块摘除，绝不用旧整文件覆盖
    const manifest: PatchManifest = {
      at: new Date().toISOString(),
      targetRoot: root,
      backupDir: madeBackup ? backupDir : (prevManifest?.backupDir ?? ''),
      files: FILE_PATCH_SPECS.map((s) => s.path),
      assets: assetRecords,
    };
    mkdirSync(this.stateDir(), { recursive: true });
    writeFileSync(this.manifestPath(), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    this.log.info?.(`桌宠软垫：注入 ${changed.length} 个文件、更新 ${assetsChanged.length} 个资源${needsCooRestart ? '（需重启 Coo 生效）' : '（刷新桌宠页面生效）'}`);
    return {
      ok: true,
      changed,
      skipped,
      assetsChanged,
      backupDir: madeBackup ? backupDir : null,
      needsCooRestart,
      version,
    };
  }

  restore(): { ok: boolean; restored: string[]; removedAssets: string[]; needsCooRestart: boolean } {
    const root = this.targetRoot();
    if (!existsSync(root)) throw new Error('找不到桌面宠物目录：' + root);
    const restored: string[] = [];
    let needsCooRestart = false;
    for (const spec of FILE_PATCH_SPECS) {
      const full = join(root, spec.path);
      if (!existsSync(full)) continue;
      const original = readFileSync(full, 'utf8');
      const res = removePatchesFromText(spec, original);
      if (res.changed) {
        writeFileSync(full, res.text, 'utf8');
        restored.push(spec.path);
        if (spec.needsCooRestart) needsCooRestart = true;
      }
    }
    const manifest = this.readManifest();
    const removedAssets: string[] = [];
    for (const rel of SOFT_PAD_ASSET_FILES) {
      const dst = join(root, rel);
      const rec = manifest?.assets?.find((a) => a.path === rel);
      if (existsSync(dst) && (!rec || !rec.existed)) {
        rmSync(dst, { force: true });
        removedAssets.push(rel);
      }
    }
    try { rmSync(this.manifestPath(), { force: true }); } catch { /* 忽略 */ }
    this.log.info?.(`桌宠软垫：摘除 ${restored.length} 个文件标记块、清理 ${removedAssets.length} 个资源`);
    return { ok: true, restored, removedAssets, needsCooRestart };
  }

  /* -------------------- 给模型的工具 -------------------- */

  tools(): unknown[] {
    return [
      {
        name: 'soft_pad_status',
        description: '查看桌宠软垫的当前配置（开关、位置、尺寸、颜色、透明度）以及目标文件标记块补丁是否齐全。',
        parameters: { type: 'object', properties: {} },
        tags: ['read'],
        handler: async () => this.describe(),
      },
      {
        name: 'soft_pad_set',
        description: '调整桌宠软垫开关、位置、尺寸、颜色、透明度，或是否软着陆时通知桌宠。写入 pad.json 后约 150ms 自动同步到桌宠画面。',
        parameters: {
          type: 'object',
          properties: {
            on: { type: 'boolean', description: '是否显示并启用软垫' },
            widthPx: { type: 'number', description: '固定像素宽度（80–1200，横屏竖屏大小完全一致）' },
            heightPx: { type: ['number', 'null'], description: '固定像素高度（24–600），null 自动按 widthPx × 0.37' },
            screenX: { type: ['number', 'null'], description: '虚拟桌面全局中心 X（DIP，可为负）' },
            screenY: { type: ['number', 'null'], description: '虚拟桌面全局顶面 Y（DIP，可为负）' },
            locked: { type: 'boolean', description: '是否锁定位置防误拖' },
            pinBar: { type: 'boolean', description: '是否常驻显示软垫悬浮侧栏' },
            x: { type: 'number', description: '兼容横向比例（0–1）' },
            y: { type: 'number', description: '兼容纵向比例（0–1）' },
            w: { type: 'number', description: '兼容宽度比例（0.04–0.95）' },
            h: { type: ['number', 'null'], description: '兼容高度比例' },
            color: { type: 'string', description: '十六进制颜色，例如 #8fd3ff、#ffb3c6' },
            opacity: { type: 'number', description: '不透明度（0.1–1）' },
            image: {
              type: 'string',
              description: '软垫款式文件名：pad-starry.png（星空丝绒）、pad-strawberry.png（草莓奶霜）、pad-gingham.png（奶咖格子）、pad-knit.png（抹茶针织）、pad-cloud.png（晴空云朵）、softpad.png（纯色绒面可调色），或 none（渐变款）',
            },
            notifyCoo: { type: 'boolean', description: '丢到软垫软着陆时是否发一条 touch 事件给 Coo' },
            bounce: { type: 'boolean', description: '弹力床模式：越高越弹，像落在软床上' },
            bounceStrength: { type: 'number', description: '弹力系数（0.35–0.85，默认 0.62）' },
            autoPlay: { type: 'boolean', description: '桌宠闲逛时是否偶尔主动蹦上软垫玩' },
            autoPlayFreq: { type: 'string', enum: ['low', 'mid', 'high'], description: '自己去玩床的频率（low 偶尔 / mid 适中 / high 爱玩）' },
            paddleMode: { type: 'boolean', description: '弹砖块 / 拍飞整活模式：往上拖软垫可把桌宠弹飞，撞屏幕顶和左右墙反弹' },
          },
        },
        tags: ['act'],
        handler: async (args: Record<string, unknown>) => {
          const r = this.setPad(args ?? {});
          const p = r.pad;
          const pos = p.screenX !== null && p.screenY !== null ? `桌面 (${p.screenX}, ${p.screenY})` : `(${Math.round(p.x * 100)}%, ${Math.round(p.y * 100)}%)`;
          return `软垫已更新：${p.on ? '开启' : '关闭'}，款式 ${p.image}，位置 ${pos}，尺寸 ${p.widthPx}px${p.heightPx ? `×${p.heightPx}px` : '（高度自动）'}，颜色 ${p.color}，透明度 ${Math.round(p.opacity * 100)}%，弹力床${p.bounce ? `开启(${p.bounceStrength})` : '关闭'}，自己玩${p.autoPlay ? '开启' : '关闭'}，${p.locked ? '已锁定' : '可拖动'}。`;
        },
      },
      {
        name: 'soft_pad_apply',
        description: '使用注释标记块将软垫功能注入桌宠（幂等，兼容 pet-moves）。改动 host/electron-main.cjs 或 host/preload.cjs 后需重启 Coo 生效。',
        parameters: {
          type: 'object',
          properties: { force: { type: 'boolean', description: '版本不匹配时也强制尝试注入' } },
        },
        tags: ['act'],
        handler: async (args: Record<string, unknown>) => {
          const r = this.apply({ force: args?.force === true });
          return `软垫注入完成：改动 ${r.changed.length} 个源码/页面文件、${r.assetsChanged.length} 个资源${r.needsCooRestart ? '，需要重启 Coo 生效' : '，刷新桌宠页面即可生效'}。`;
        },
      },
      {
        name: 'soft_pad_restore',
        description: '仅摘除桌宠文件里的 soft-pad 标记块并移除软垫资源文件，不影响 pet-moves 等其他插件改动。',
        parameters: { type: 'object', properties: {} },
        tags: ['act'],
        handler: async () => {
          const r = this.restore();
          return `已摘除 ${r.restored.length} 个文件的 soft-pad 标记块、清理 ${r.removedAssets.length} 个资源${r.needsCooRestart ? '；重启 Coo 生效' : ''}。`;
        },
      },
    ];
  }

  describe(): string {
    const st = this.status();
    const pad = this.getPad().pad;
    const missing = [
      ...st.files.filter((f) => !f.applied).map((f) => f.path),
      ...st.assets.filter((a) => !a.same).map((a) => a.path),
    ];
    const pos = pad.screenX !== null && pad.screenY !== null
      ? `桌面 (${pad.screenX}, ${pad.screenY})`
      : `(${Math.round(pad.x * 100)}%, ${Math.round(pad.y * 100)}%)`;
    return [
      `桌宠软垫：${pad.on ? '开启' : '关闭'}，款式 ${pad.image}，位置 ${pos}，尺寸 ${pad.widthPx}px${pad.heightPx ? `×${pad.heightPx}px` : '（高度自动）'}，颜色 ${pad.color}，透明度 ${Math.round(pad.opacity * 100)}%，弹力床${pad.bounce ? `开启(${pad.bounceStrength})` : '关闭'}，自己玩${pad.autoPlay ? '开启' : '关闭'}，${pad.locked ? '已锁定' : '可拖动'}，侧栏${pad.pinBar ? '常驻' : '悬停显示'}`,
      `标记块补丁：${st.appliedCount}/${st.total} 项一致（桌宠 ${st.version || '未知'}${st.supported ? '' : '，未验证版本'}）`,
      `目录：${st.targetRoot}`,
      missing.length ? `待补回/更新：${missing.join('、')}` : '全部已就绪',
      `配置：${st.padPath}`,
    ].join('\n');
  }
}

function cleanPluginCfg(p: Partial<SoftPadPluginConfig>): Partial<SoftPadPluginConfig> {
  const out: Partial<SoftPadPluginConfig> = {};
  if (typeof p.targetRoot === 'string') out.targetRoot = p.targetRoot;
  if (typeof p.padFile === 'string') out.padFile = p.padFile;
  if (typeof p.cooPort === 'number' && Number.isFinite(p.cooPort)) out.cooPort = Math.min(65535, Math.max(1024, Math.round(p.cooPort)));
  if (typeof p.petPort === 'number' && Number.isFinite(p.petPort)) out.petPort = Math.min(65535, Math.max(1024, Math.round(p.petPort)));
  if (typeof p.autoApply === 'boolean') out.autoApply = p.autoApply;
  return out;
}
