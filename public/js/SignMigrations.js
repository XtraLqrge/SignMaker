/* Stored typography upgrades preserve text content and explicit later choices. */
window.SignMakerMigrations = (() => {
  const key = "signMaker.migrations.typographyAndBanners.v1";
  const legacyFont = value => typeof value === "string" && /^Series\s+EEM$/i.test(value.trim());
  const bannerKeys = new Set(["bannerType", "bannerType2", "bannerCustomText", "bannerCustomText2"]);
  const fontKey = name => /font(?:family)?\d*$/i.test(name);
  const controlFontKey = name => /controltext.*font/i.test(name);
  const migrate = (root, inheritedControl = false, visited = new WeakSet()) => {
    if (!root || typeof root !== "object" || visited.has(root)) return false;
    visited.add(root);
    let changed = false;
    const type = root._elementType || root.__undoType || root.blockElemType ||
      (root.constructor?.name !== "Object" && !Array.isArray(root) ? root.constructor?.name : "");
    const control = type ? type === "ControlTextElement" || type === "sdCtrlText"
      : root.textContent !== undefined && root.spacing !== undefined && root.glow === undefined && root.horizPadding === undefined
        ? true : inheritedControl;
    for (const [name, value] of Object.entries(root)) {
      if (legacyFont(value) && fontKey(name)) {
        root[name] = name === "variantFont" ? ""
          : controlFontKey(name) || control && /^fontFamily$/i.test(name) ? "Series EM" : "Series E";
        changed = true;
      } else if (bannerKeys.has(name) && typeof value === "string" && /^none$/i.test(value.trim())) {
        root[name] = "";
        changed = true;
      } else if (["data", "workspaceData"].includes(name) && typeof value === "string") {
        const converted = serialized(value);
        if (converted !== value) { root[name] = converted; changed = true; }
      } else if (value && typeof value === "object") {
        changed = (typeof value.data === "string" && Array.isArray(value.variants)
          ? template(value) : migrate(value, control, visited)) || changed;
      }
    }
    return changed;
  };
  const serialized = value => {
    if (typeof value !== "string") return value;
    try {
      const parsed = JSON.parse(value);
      return migrate(parsed) ? JSON.stringify(parsed) : value;
    } catch { return value; }
  };
  const template = record => {
    let changed = false;
    for (const variant of Array.isArray(record.variants) ? record.variants : []) {
      if (!variant || !legacyFont(variant.fontFamily)) continue;
      // Bake the old uniform override into its document before converting each
      // element, so control text receives EM and other text receives E.
      const data = JSON.parse(variant.data || record.data);
      const override = value => {
        if (!value || typeof value !== "object") return;
        for (const name of Object.keys(value)) {
          if (name === "fontFamily") value[name] = "Series EEM";
          else override(value[name]);
        }
      };
      override(data); migrate(data);
      variant.data = JSON.stringify(data);
      variant.fontFamily = "";
      changed = true;
    }
    return migrate(record) || changed;
  };
  const preference = (name, value) => {
    if (legacyFont(value)) return controlFontKey(name) ? "Series EM" : "Series E";
    return serialized(value);
  };
  const runOnce = async ({storage = window.localStorage, hasIndexedDB = !!window.indexedDB, readSnapshot, readPersistent, writePersistent, migratePreferences, getTemplates, snapshotKey}) => {
    try { if (storage.getItem(key) === "1") return null; } catch {}
    try { if (await readPersistent(key) === "1") return null; } catch {}
    let snapshot = null;
    try {
      snapshot = serialized(await readSnapshot());
      if (snapshot) {
        let savedPersistently = false;
        try { await writePersistent(snapshotKey, snapshot); savedPersistently = true; }
        catch (error) { if (hasIndexedDB) throw error; }
        try { storage.setItem(snapshotKey, snapshot); }
        catch (error) {
          if (!savedPersistently) throw error;
          // An older local copy must not shadow the upgraded backup.
          try { storage.removeItem(snapshotKey); storage.setItem(`${snapshotKey}.backend`, "indexedDB"); } catch {}
        }
      }
      await migratePreferences();
      const db = await getTemplates();
      await db.migrateTemplates(template);
      // Only completed writes earn the marker; failed transactions retry.
      await writePersistent(key, "1");
      try { storage.setItem(key, "1"); } catch {}
    } catch (error) {
      console.warn("Unable to finish the saved typography upgrade; it will retry next load.", error);
    }
    return snapshot;
  };
  const layoutKey = "signMaker.migrations.panelBordersAndNumerals.v1";
  const numeralSpacingKey = "signMaker.migrations.numeralBoundarySpacing.v1";
  const textBlockTypes = new Set(["ControlTextElement", "ActionMessageElement", "AdvisoryMessageElement"]);
  const serializedLayoutFields = new Set(["data", "workspaceData", "editorData"]);

  const migrateSignLayout = (root, choice, options = {}) => {
    const { preset = false, updateBorders = true } = options;
    const legacy = Panel.legacyBorderThickness;
    const current = Panel.standardBorderThickness;
    let changed = false;
    const set = (record, field, value) => {
      if (record[field] === value) return;
      record[field] = value;
      changed = true;
    };
    const updateAttachedTabs = (tabs, oldWidth, newWidth) => {
      if (!Array.isArray(tabs)) return;
      for (const tab of tabs) {
        if (!tab || typeof tab !== "object") continue;
        if (tab.borderThickness == null || parseFloat(tab.borderThickness) === oldWidth) {
          set(tab, "borderThickness", newWidth);
        }
        updateAttachedTabs(tab.nestedExitTabs, oldWidth, newWidth);
      }
    };

    const updateBlock = (block, width) => {
      if (!block || typeof block !== "object") return;
      const type = block._elementType || block.__undoType || Control.prototype.blockToClassElems.getElem(block);
      if (type === "DividerElement" || !type && block.dividerWidth !== undefined) {
        if (updateBorders) set(block, "dividerHeight", width);
        return;
      }
      if (typeof block.textContent !== "string" || !/ {2,}/.test(block.textContent)) return;
      const isLegacyText = !type && !["arrow", "icon", "shieldBase", "type", "logo", "tollLogo", "glow", "beacon", "blockElements"]
        .some(field => field in block);
      if (!isLegacyText && !textBlockTypes.has(type)) return;
      const enabled = block.useNumeralFormatting ?? (type !== "ControlTextElement" &&
        (!isLegacyText || block.spacing === undefined || block.horizPadding !== undefined));
      if (!enabled) return;
      // Retain editable fractions and literal line breaks when saving the text.
      const tokens = TextElement.prototype.splitString.call({ ...block, useNumeralFormatting: true }, { preserveInput: true });
      set(block, "textContent", tokens.map(({ type, value }) => {
        const isNewlyEnlarged = type === "numeralSpace" ||
          (updateBorders && (type === "numeral" || type === "fractionSpace"));
        return isNewlyEnlarged ? value.replace(/ {2,}/g, " ") : value;
      }).join(""));
    };

    const visit = (value, width = choice === "legacy" ? legacy : current) => {
      if (!value || typeof value !== "object") return;
      if (updateBorders && value.sign && typeof value.sign === "object" &&
          ("borderThickness" in value || Array.isArray(value.sign.subPanels))) {
        const oldWidth = value.borderThickness == null && value.hideBorder !== true
          ? legacy : Panel.getBorderThickness(value);
        const updateBorder = choice === "current" && (!preset || oldWidth === legacy);
        width = updateBorder ? current : oldWidth;
        if (updateBorder) {
          set(value, "borderThickness", width);
          updateAttachedTabs(value.exitTabs, oldWidth, width);
          if (parseFloat(value.outerBorderThickness) === legacy) set(value, "outerBorderThickness", width);
        }
        if (value.outerBorder === true && value.outerBorderThickness == null) {
          set(value, "outerBorderThickness", width);
        }
      }

      if (Array.isArray(value.rows)) {
        for (const row of value.rows) {
          if (!Array.isArray(row)) continue;
          for (const block of row) updateBlock(block, width);
        }
      }

      for (const [name, child] of Object.entries(value)) {
        if (serializedLayoutFields.has(name) && typeof child === "string") {
          set(value, name, migrateSerializedLayout(child, choice, options));
        } else if (child && typeof child === "object") {
          visit(child, width);
        }
      }
    };

    visit(root);
    return changed;
  };

  const migrateSerializedLayout = (snapshot, choice, options) => {
    if (!snapshot || typeof snapshot !== "string") return snapshot;
    let data;
    try { data = JSON.parse(snapshot); } catch { return snapshot; }
    return migrateSignLayout(data, choice, options) ? JSON.stringify(data) : snapshot;
  };

  const runSignLayoutOnce = async ({
    storage = window.localStorage, hasIndexedDB = !!window.indexedDB, readSnapshot,
    readPersistent, writePersistent, getTemplates, snapshotKey, existingPreferences, chooseBorder,
  }) => {
    const readLocal = (key) => {
      try { return storage.getItem(key); } catch { return null; }
    };
    const write = async (key, value) => {
      if (hasIndexedDB) await writePersistent(key, value);
      try { storage.setItem(key, value); } catch (error) {
        if (!hasIndexedDB) throw error;
        if (key === snapshotKey) {
          try { storage.removeItem(key); } catch {}
        }
      }
    };

    let choice = "current";
    let snapshot = null;
    try {
      let marker = readLocal(layoutKey);
      if (marker !== "legacy" && marker !== "current" && hasIndexedDB) {
        marker = await readPersistent(layoutKey) || marker;
      }
      const updateBorders = marker !== "legacy" && marker !== "current";
      const pending = marker === "pending-legacy" || marker === "pending-current";
      if (!updateBorders) {
        choice = marker;
        const spacingMarker = readLocal(numeralSpacingKey) || (hasIndexedDB ? await readPersistent(numeralSpacingKey) : null);
        if (spacingMarker === "1") return { choice, snapshot };
      }
      if (pending) choice = marker.slice("pending-".length);
      snapshot = await readSnapshot();
      const db = hasIndexedDB ? await getTemplates() : null;
      if (updateBorders && !pending) {
        if (!snapshot && !existingPreferences && !(await db?.getAllTemplates())?.length) {
          await write(numeralSpacingKey, "1");
          await write(layoutKey, choice);
          return { choice, snapshot };
        }
        choice = await chooseBorder();
        // Record the answer before changing data, so an interrupted upgrade
        // can safely finish on the next visit with the same preference.
        await write(layoutKey, "pending-" + choice);
      }

      const options = { updateBorders };
      await db?.migrateTemplates(record => migrateSignLayout(record, choice, options));
      const migrated = migrateSerializedLayout(snapshot, choice, options);
      if (migrated !== snapshot) await write(snapshotKey, migrated);
      snapshot = migrated;
      await write(numeralSpacingKey, "1");
      if (updateBorders) await write(layoutKey, choice);
    } catch (error) {
      console.warn("Unable to finish the saved sign layout upgrade. It will retry next load.", error);
    }
    return { choice, snapshot };
  };

  return { key, migrate, serialized, template, preference, runOnce, layoutKey, migrateSerializedLayout, migrateSignLayout, runSignLayoutOnce };
})();
