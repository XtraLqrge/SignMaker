/* Render special arrow panels without adding their editor layout to startup. */
window.SignMakerSpecialPanelLayout = (() => {
  const render = ({ mode, panel, index, signElmt, createShield,
    markSelectedRenderedSubpanel, bindRenderedBlockSelection, selectRenderedPanelArea }) => {
          if (mode === "roundabout") {
            const model=window.SignMakerRoundabout.render(signElmt,panel.sign);
            window.SignMakerRoundabout.directions.forEach((direction,subPanelIndex)=>{
              const subPanel=panel.sign.subPanels[subPanelIndex];
              if(!subPanel||!model.exits[direction])return;
              const frame=document.createElement('div');frame.className=`subPanelDisplay roundaboutDestination roundabout-${direction}`;
              frame.dataset.panelIndex=String(index);frame.dataset.subpanelIndex=String(subPanelIndex);
              markSelectedRenderedSubpanel(frame,subPanelIndex);
              const contents=document.createElement('div');contents.className=`signContentContainer shieldPosition${panel.sign.shieldPosition}`;
              const shields=document.createElement('div');shields.className='shieldsContainer';createShield(subPanel.shields,shields);contents.append(shields);
              const blocks=subPanel.blockElements.createElement(panel,subPanel);bindRenderedBlockSelection(blocks,subPanelIndex);contents.append(blocks);frame.append(contents);
              frame.addEventListener('click',e=>{e.stopPropagation();selectRenderedPanelArea({panelIndex:index,subPanelIndex,menu:'subpanel',flashTarget:frame});});
              signElmt.append(frame);
            });
            signElmt.addEventListener('click',event=>{event.stopPropagation();selectRenderedPanelArea({panelIndex:index,menu:'guideArrows',guideMode:'roundabout',suppressRedraw:true});});
            return true;
          }

          if (mode === "diagrammatic") {
            signElmt.classList.add("diagrammaticSign");
            window.SignMakerDiagrammatics.render(signElmt, panel.sign);
            (panel.warningDiamond ? panel.sign.subPanels.slice(0, 1) : panel.sign.subPanels).forEach((subPanel,subPanelIndex)=>{
              const frame=document.createElement('div');frame.className='subPanelDisplay diagrammaticSubpanel';
              frame.dataset.panelIndex=String(index);frame.dataset.subpanelIndex=String(subPanelIndex);
              markSelectedRenderedSubpanel(frame,subPanelIndex);
              const contents=document.createElement('div');contents.className=`signContentContainer shieldPosition${panel.sign.shieldPosition}`;
              const shields=document.createElement('div');shields.className='shieldsContainer';createShield(subPanel.shields,shields);contents.append(shields);
              const blocks=subPanel.blockElements.createElement(panel,subPanel);bindRenderedBlockSelection(blocks,subPanelIndex);contents.append(blocks);frame.append(contents);
              signElmt.append(frame);
              window.SignMakerDiagrammatics.attachSubpanel(frame,panel.sign,subPanelIndex,contents);
              const selectAssembly = event => {
                if (event.target.closest('.diagrammaticSubpanelHandle')) return;
                if (window.SignMakerDiagrammatics.openAssembly({frame,sign:panel.sign,index:subPanelIndex,panelIndex:index,selectRenderedPanelArea})) {
                  event.preventDefault();event.stopImmediatePropagation();
                }
              };
              frame.addEventListener('pointerdown',e=>e.stopPropagation());
              frame.addEventListener('click',selectAssembly,true);
              frame.addEventListener('contextmenu',selectAssembly,true);
              frame.addEventListener('click',e=>{e.stopPropagation();selectRenderedPanelArea({panelIndex:index,subPanelIndex,menu:'subpanel',flashTarget:frame});});
            });
            signElmt.addEventListener("click", (event) => {
              event.stopPropagation();
              selectRenderedPanelArea({ panelIndex: index, menu: "guideArrows",
                guideMode: "diagrammatic", suppressRedraw: true });
            });
            return true;
          }

    return false;
  };
  // Extend full-bleed vertical dividers through surrounding padding to the sign
  // edge or other content; a transform keeps the row height unchanged.
  const layoutVerticalFullBleedDividers = (signElmt) => {
    const dividers = signElmt.querySelectorAll(".dividerElement.vertical.fullBleed");
    dividers.forEach((divider) => { divider.style.transform = ""; });

    for (const divider of dividers) {
      const rect = divider.getBoundingClientRect();
      if (!rect.height || !divider.offsetHeight) continue;
      let top = rect.top, bottom = rect.bottom;

      for (let element = divider; element !== signElmt && element.parentElement; element = element.parentElement) {
        const parent = element.parentElement;
        const style = window.getComputedStyle(parent);
        const elementStyle = window.getComputedStyle(element);
        const parentRect = parent.getBoundingClientRect();
        const innerTop = parentRect.top + (parseFloat(style.borderTopWidth) || 0);
        const innerBottom = parentRect.bottom - (parseFloat(style.borderBottomWidth) || 0);
        const topSpace = (parseFloat(style.paddingTop) || 0) + Math.max(0, parseFloat(elementStyle.marginTop) || 0);
        const bottomSpace = (parseFloat(style.paddingBottom) || 0) + Math.max(0, parseFloat(elementStyle.marginBottom) || 0);
        if (top - innerTop <= topSpace + 0.5) top = Math.min(top, innerTop);
        if (innerBottom - bottom <= bottomSpace + 0.5) bottom = Math.max(bottom, innerBottom);
      }

      if (top === rect.top && bottom === rect.bottom) continue;
      const layoutScale = divider.offsetHeight / rect.height;
      divider.style.transform =
        `translateY(${(top - rect.top) * layoutScale}px) scaleY(${(bottom - top) / rect.height})`;
    }
  };

  const diamondDimensions = (corners, centerY, clearance, radius, minimumExtent) => {
    // With the vertical center fixed, find the horizontal center of the
    // diagonal edges that enclose the content.
    let left = Infinity, right = -Infinity;
    for (const [x, y] of corners) {
      const rise = Math.abs(y - centerY);
      left = Math.min(left, x - rise);
      right = Math.max(right, x + rise);
    }
    const centerX = (left + right) / 2;
    const distances = corners.map(([x, y]) => {
      const dx = x - centerX, dy = y - centerY;
      return [Math.abs(dx + dy) * Math.SQRT1_2, Math.abs(dy - dx) * Math.SQRT1_2];
    });
    const halfSide = Math.max(0, ...distances.flat());
    let low = halfSide + clearance;
    let high = low + radius;
    for (let i = 0; i < 14; i++) {
      const half = (low + high) / 2;
      const inner = half - clearance;
      const curve = Math.min(inner, Math.max(0, radius - clearance));
      const tangent = inner - curve;
      const fits = distances.every(([u, v]) => u <= inner && v <= inner &&
        Math.hypot(Math.max(0, u - tangent), Math.max(0, v - tangent)) <= curve + 1e-6);
      if (fits) high = half;
      else low = half;
    }
    const roundedLoss = 2 * radius * (Math.SQRT2 - 1);
    const side = Math.max(2 * high, 2 * radius, (minimumExtent + roundedLoss) * Math.SQRT1_2);
    return {
      side, extent: side * Math.SQRT2 - roundedLoss,
      x: -centerX,
      y: -centerY
    };
  };

  let warningTextContext;
  const measureWarningText = (block, range, scaleX, scaleY, addRect) => {
    warningTextContext ??= document.createElement('canvas').getContext('2d');
    const context = warningTextContext;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent;
      if (!value.trim()) continue;
      const style = getComputedStyle(node.parentElement);
      if (style.visibility !== 'visible' || style.display === 'none') continue;
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      if (!context) {
        addRect(rect, true);
        continue;
      }
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      context.fontKerning = style.fontKerning;
      const text = style.textTransform === 'uppercase' ? value.toUpperCase()
        : style.textTransform === 'lowercase' ? value.toLowerCase() : value;
      if ('letterSpacing' in context) context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      if ('wordSpacing' in context) context.wordSpacing = style.wordSpacing === 'normal' ? '0px' : style.wordSpacing;
      const ink = context.measureText(text);
      const baseline = rect.top + ink.fontBoundingBoxAscent * scaleY;
      const top = baseline - ink.actualBoundingBoxAscent * scaleY;
      const bottom = baseline + ink.actualBoundingBoxDescent * scaleY;
      // DOM advance boxes can be narrower than the ink of the first or last
      // character. Account for overhang while keeping the laid-out line width.
      const left = rect.left - Math.max(0, ink.actualBoundingBoxLeft) * scaleX;
      const right = rect.right + Math.max(0, ink.actualBoundingBoxRight - ink.width) * scaleX;
      const bounds = [left, right, top, bottom].every(Number.isFinite) && bottom > top
        ? {left, right, top, bottom} : rect;
      addRect(bounds, true);
    }
  };

  const renderWarningFace = (signElmt, post) => {
    const panelElmt = signElmt.closest('.panel.warningDiamond');
    if (!panelElmt) return false;
    const panel = post?.panels[Number(panelElmt.dataset.panelIndex)];
    if (!panel) return false;
    const container = signElmt.parentElement;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 20;
    const radius = panel.corner === 'Sharp' ? 0 :
      (Number.isFinite(parseFloat(panel.borderRadius)) ? Math.max(0, parseFloat(panel.borderRadius)) : 0.75) * rem;
    const outer = panel.outerBorder ? Panel.getOuterBorderThickness(panel) * rem : 0;
    const border = Panel.getBorderThickness(panel) * rem;
    const signRect = signElmt.getBoundingClientRect();
    const style = getComputedStyle(signElmt);
    const scaleX = signRect.width / parseFloat(style.width) || 1;
    const scaleY = signRect.height / parseFloat(style.height) || 1;
    const originX = (signRect.left + signRect.right) / 2;
    const originY = (signRect.top + signRect.bottom) / 2;
    const corners = [];
    let textTop = Infinity, textBottom = -Infinity;
    let contentTop = Infinity, contentBottom = -Infinity;
    const addRect = ({left, right, top, bottom}, isText = false) => {
      if (right <= left || bottom <= top) return;
      const y1 = (top - originY) / scaleY, y2 = (bottom - originY) / scaleY;
      contentTop = Math.min(contentTop, y1);
      contentBottom = Math.max(contentBottom, y2);
      if (isText) {
        textTop = Math.min(textTop, y1);
        textBottom = Math.max(textBottom, y2);
      }
      for (const x of [left, right]) {
        const dx = (x - originX) / scaleX;
        corners.push([dx, y1], [dx, y2]);
      }
    };
    const drawing = signElmt.querySelector('.diagrammaticDrawing[src]');
    if (drawing) addRect(window.SignMakerDiagrammatics.warningArtworkBounds(drawing) ?? signRect);
    const range = document.createRange();
    for (const block of signElmt.querySelectorAll('[data-sign-row][data-sign-block], .shieldsContainer, .standardGuideArrowImage')) {
      const blockStyle = getComputedStyle(block);
      if (blockStyle.visibility === 'hidden') continue;
      if (block.matches('.bE-textElement')) {
        if (blockStyle.backgroundColor !== 'rgba(0, 0, 0, 0)') addRect(block.getBoundingClientRect());
        measureWarningText(block, range, scaleX, scaleY, addRect);
      } else {
        addRect(block.getBoundingClientRect());
      }
    }
    const minExtent = Math.max(1.5, Panel.fixedDimension(panel.fixedWidthRem) || 0,
      Panel.fixedDimension(panel.fixedHeightRem) || 0) * rem;
    const centerY = Number.isFinite(textTop) ? (textTop + textBottom) / 2
      : corners.length ? (contentTop + contentBottom) / 2 : 0;
    const {side, extent, x, y} = diamondDimensions(corners.length ? corners : [[0, 0]],
      centerY, outer + border + 0.22 * rem, radius, minExtent);
    const px = value => value.toFixed(3) + 'px';
    const setLength = (property, value) => {
      const length = px(value);
      if (container.style.getPropertyValue(property) !== length) container.style.setProperty(property, length);
    };
    setLength('--warningDiamondExtent', extent);
    setLength('--warningDiamondContentX', x);
    setLength('--warningDiamondContentY', y);

    const namespace = 'http://www.w3.org/2000/svg';
    let face = container.querySelector(':scope > .warningDiamondFace');
    if (!face) {
      face = document.createElementNS(namespace, 'svg');
      face.setAttribute('class', 'warningDiamondFace');
      face.setAttribute('aria-hidden', 'true');
      container.prepend(face);
    }
    const viewBox = [-extent / 2, -extent / 2, extent, extent].map(value => value.toFixed(3)).join(' ');
    if (face.getAttribute('viewBox') !== viewBox) {
      face.setAttribute('viewBox', viewBox);
    }
    const fill = 'var(--panelFillColor)';
    const square = (inset, color) => {
      const size = side - 2 * inset;
      return size > 0
        ? `<rect x="${(-size / 2).toFixed(3)}" y="${(-size / 2).toFixed(3)}" width="${size.toFixed(3)}" height="${size.toFixed(3)}" rx="${Math.max(0, radius - inset).toFixed(3)}" fill="${color}"/>`
        : '';
    };
    const artwork = `<g transform="rotate(45)">${square(0, fill)}${square(outer, 'var(--panelBorderColor)')}${square(outer + border, fill)}</g>`;
    if (face._warningArtwork !== artwork) {
      face.innerHTML = artwork;
      face._warningArtwork = artwork;
    }
    return true;
  };

          const bindRenderedBlockSelection = (blockMasterElmt, { index, subPanelIndex,
            currentlyEditingGroupPath, currentlySelectedPanelIndex, currentlySelectedSubPanelIndex,
            currentlySelectedRowIndex, currentlySelectedBlockIndex, selectRenderedPanelArea }) => {
            const bindControl = (master, groupPath = []) => {
              master.dataset.panelIndex = String(index);
              master.dataset.subpanel = String(subPanelIndex);
              const samePath = JSON.stringify(groupPath) === JSON.stringify(currentlyEditingGroupPath);
              const rows = Array.from(master.children).filter(element => element.classList.contains("blockElementRow"));
              rows.forEach((rowElmt, indexInLayout) => {
                const rowIndex = Number(rowElmt.dataset.signRow ?? indexInLayout);
                rowElmt.dataset.signRow = String(rowIndex);
                rowElmt.classList.toggle("selectedRenderedBlockRow", samePath && index === currentlySelectedPanelIndex && subPanelIndex === currentlySelectedSubPanelIndex && rowIndex === currentlySelectedRowIndex);
                rowElmt.addEventListener("click", event => {
                  if (event.target.closest("[data-sign-row][data-sign-block]")?.closest(".blockElementMaster") === master) return;
                  event.stopPropagation();
                  selectRenderedPanelArea({ panelIndex:index, subPanelIndex, rowIndex, blockIndex:0, groupPath, menu:"subpanel", flashTarget:rowElmt });
                });
              });
              master.querySelectorAll("[data-sign-row][data-sign-block]").forEach(blockElmt => {
                if (blockElmt.closest(".blockElementMaster") !== master) return;
                const rowIndex = Number(blockElmt.dataset.signRow), blockIndex = Number(blockElmt.dataset.signBlock);
                blockElmt.classList.toggle("selectedRenderedBlockElement", samePath && index === currentlySelectedPanelIndex && subPanelIndex === currentlySelectedSubPanelIndex && rowIndex === currentlySelectedRowIndex && blockIndex === currentlySelectedBlockIndex);
                blockElmt.addEventListener("click", event => {
                  event.preventDefault(); event.stopPropagation();
                  selectRenderedPanelArea({ panelIndex:index, subPanelIndex, rowIndex, blockIndex, groupPath, menu:"subpanel", flashTarget:blockElmt });
                });
                blockElmt.addEventListener("contextmenu", event => {
                  event.preventDefault(); event.stopPropagation();
                  selectRenderedPanelArea({ panelIndex:index, subPanelIndex, rowIndex, blockIndex, groupPath, menu:"subpanel", flashTarget:blockElmt });
                  window.SignMakerBlockMenu?.open(event);
                });
                const nested = blockElmt.querySelector(".bE-groupedBlockElementContent");
                if (nested) bindControl(nested, groupPath.concat({ rowIndex, blockIndex }));
                // Table cells nest one level deeper; a click on a cell's empty
                // area (or a blank cell) opens that cell.
                blockElmt.querySelectorAll(".bE-tableCell").forEach(cellElmt => {
                  if (cellElmt.closest("[data-sign-row][data-sign-block]") !== blockElmt) return;
                  const cellPath = groupPath.concat({ rowIndex, blockIndex, cellRow: Number(cellElmt.dataset.cellRow), cellCol: Number(cellElmt.dataset.cellCol) });
                  cellElmt.addEventListener("click", event => {
                    if (event.target.closest(".bE-tableCellContent [data-sign-row][data-sign-block]")?.closest(".bE-tableCell") === cellElmt) return;
                    event.preventDefault(); event.stopPropagation();
                    selectRenderedPanelArea({ panelIndex:index, subPanelIndex, rowIndex:0, blockIndex:0, groupPath:cellPath, menu:"subpanel", flashTarget:cellElmt });
                  });
                  const content = Array.from(cellElmt.children).find(child => child.classList.contains("bE-tableCellContent"));
                  if (content) bindControl(content, cellPath);
                });
              });
            };
            if (blockMasterElmt) bindControl(blockMasterElmt);
          };

  const addSubpanel = ({sign,bounds,panelIndex,selectRenderedPanelArea,updateForm,redraw,clamp}) => {
    if(sign?.arrowMode!=='diagrammatic'||!bounds||!['x','y','width','height'].every(k=>Number.isFinite(bounds[k])))return;
    const diagrammatics=window.SignMakerDiagrammatics;
    sign.subPanels.forEach((subPanel,index)=>{
      subPanel.diagrammaticBounds=diagrammatics.assemblyBounds(sign,index);
    });
    sign.newSubPanel();
    const subPanelIndex=sign.subPanels.length-1,subPanel=sign.subPanels[subPanelIndex];
    const x=clamp(bounds.x,0,.99),y=clamp(bounds.y,0,.99);
    subPanel.diagrammaticBounds={x,y,width:clamp(bounds.width,.01,1-x),height:clamp(bounds.height,.01,1-y)};
    diagrammatics.selectAssembly(subPanel);
    selectRenderedPanelArea({panelIndex,subPanelIndex,menu:'guideArrows',guideMode:'diagrammatic',suppressRedraw:true});
    updateForm();redraw();
  };
  const editModel = (sign, kind, change, updateForm, redraw, shouldRedraw = true) => {
    if (!sign) return;
    const service = kind === "roundabout" ? window.SignMakerRoundabout : window.SignMakerDiagrammatics;
    sign[kind] = service.normalize(sign[kind]);
    if (kind === "roundabout") change(sign[kind]); else change(sign[kind], sign);
    if (shouldRedraw) { updateForm(); redraw(); }
  };
  return { render, layoutVerticalFullBleedDividers, renderWarningFace, bindRenderedBlockSelection, addSubpanel, editModel };
})();
