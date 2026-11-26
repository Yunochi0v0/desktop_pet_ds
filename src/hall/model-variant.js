// 模型 → 预设档位归类（ds / kimi / glm / other）。
// 工作台的「单人房间」和「团队看终端」都按这个口径判断，避免两处正则各写一套。
// 只认模型/厂商名，不认角色：用户换成别的模型，动画要跟着模型走。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PetModelVariant = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const VARIANTS = ['ds', 'kimi', 'glm'];

  // 顺序有讲究：GLM/Kimi 的判定在前，DeepSeek 放后，其余一律 other。
  const RULES = [
    { variant: 'glm', test: /glm|zhipu|chatglm/ },
    { variant: 'kimi', test: /kimi|moonshot/ },
    { variant: 'ds', test: /deepseek/ },
  ];

  function hayOf(provider, model, name) {
    return [provider, model, name].filter(Boolean).join(' ').toLowerCase();
  }

  function variantOf(provider, model, name) {
    const hay = hayOf(provider, model, name);
    if (!hay) return 'other';
    for (const rule of RULES) {
      if (rule.test.test(hay)) return rule.variant;
    }
    return 'other';
  }

  function isPreset(provider, model, name) {
    return VARIANTS.indexOf(variantOf(provider, model, name)) >= 0;
  }

  return { VARIANTS, RULES, hayOf, variantOf, isPreset };
});
