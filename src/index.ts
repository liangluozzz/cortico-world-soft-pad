import { SOFT_PAD_ID, SOFT_PAD_PLUGIN_DEFAULTS, SoftPadWorld } from './world.ts';

export default {
  id: SOFT_PAD_ID,
  label: '桌宠软垫',
  defaults: () => structuredClone(SOFT_PAD_PLUGIN_DEFAULTS()),
  create: (ctx: any) => new SoftPadWorld({
    cfg: ctx.cfg,
    dataDir: ctx.dataDir,
    log: ctx.log,
  }),
  describe: {
    summary: '给桌宠脚下垫一块可调位置、大小、颜色与透明度的软垫。把她拎起来丢到垫子上会软着陆（压扁回弹＋开心，不摔晕）；采用注释标记块注入，与 pet-moves 互不覆盖，随时一键摘除。',
  },
};
