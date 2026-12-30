const cloneSignMakerValue=(t,e=new WeakMap)=>{if(null===t||"object"!=typeof t)return t;if(e.has(t))return e.get(t);if(Array.isArray(t)){const s=[];e.set(t,s);for(const i of t)s.push(cloneSignMakerValue(i,e));return s}const s=Object.create(Object.getPrototypeOf(t));e.set(t,s);for(const i of Object.keys(t))s[i]=cloneSignMakerValue(t[i],e);return s};class Post{
/**
   * Post that contains the panels.
   * @param {string} polePosition - Position of the poles on which to display the panels.
   * @param {number} [lanesWide=1] - How many lanes wide the post should appear to be.
   * @param {string} [color=Post.prototype.colors[0]] - Visual color treatment for the post.
   */
constructor(t="Right",e=1,s=Post.prototype.colors?.[0]){t=Post.retiredPolePositions[t]??t,this.polePositions.includes(t)?this.polePosition=t:this.polePosition="Right",this.lanesWide=e>=1&&e<=6?e:1;const i=Array.isArray(Post.prototype.colors)?Post.prototype.colors:["Silver"];i.includes(s)?this.color=s:this.color=i[0];const n="number"==typeof Post.prototype.defaultThickness?Post.prototype.defaultThickness:1;this.thickness=this.normalizeThickness(n),this.copySignsOnly=!0,this.joinMatchingBanners=!0,this.showBlockBoundingBoxes=!1,this.showAlignmentGuides=!1,this.alignmentGuideSpacing=4,this.alignmentGuidePhase=0,this.panels=[],this.panelSpacing=1}
/**
   * Create a new panel for the post. Add it to the end of the list of existing panels.
   */newPanel({useDeviceDefaults:t=!0}={}){const e=new Sign;
// Settings → Defaults (GuideArrowDefaults.js) for new panels only; built-in
// templates opt out. Panels made before that editor script loads wait for it.
t&&(Post.applyDefaults||Post.pendingDefaults.push.bind(Post.pendingDefaults))(e),e.newSubPanel();const s=new Panel(e,void 0);s.newExitTab(),this.panels.push(s)}
/**
   * Duplicate an existing panel. Add it immediately after the panel being duplicated.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post.
   */
/**
   * Duplicate an existing panel. Add it immediately after the panel being duplicated.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post.
   */duplicatePanel(t){const e=this.panels[t];if(!e)return;const s=cloneSignMakerValue(e);this.panels.splice(t+1,0,s)}
/**
   * Delete an existing panel at the requested index.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post to delete.
   */deletePanel(t){this.panels.splice(t,1)}
/**
   * Shift the requested panel to the left one position swapping it with that panel to the left.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post to shift left.
   * @return {number} The new index of the shifted panel.
   */shiftLeft(t){
// If already at the far left end, return.
return t<=0?t:(this.panels.splice(t-1,2,this.panels[t],this.panels[t-1]),t-1)}
/**
   * Shift the requested panel to the right one position swaping it with that panel to the right.
   * @param {number} panelIndex - Position of the panel in the array of panels on this post to shift right.
   * @return {number} The new index of the shifted panel.
   */shiftRight(t){
// If already at the far right end, return.
return t>=this.panels.length-1?t:(this.panels.splice(t,2,this.panels[t+1],this.panels[t]),t+1)}
/**
   * Move a panel to a new position within the list.
   * @param {number} fromIndex - Current position of the panel.
   * @param {number} toIndex - Target insertion index (before adjustment for removal).
   * @return {number} The new index of the moved panel.
   */movePanel(t,e){const s=this.panels.length;if(s<2)return t;const clampIndex=(t,e)=>Math.max(0,Math.min(t,e)),i=clampIndex(t,s-1);let n=clampIndex(e,s);if(i===n||i+1===n)return i;const[o]=this.panels.splice(i,1);return o?(n>i&&n--,this.panels.splice(n,0,o),n):i}normalizeThickness(t){const e="number"==typeof Post.prototype.defaultThickness?Post.prototype.defaultThickness:1,s="string"==typeof t?parseFloat(t):Number(t);return Math.min(2.5,Math.max(0,Number.isFinite(s)?s:e))}static get defaultHeight(){return 30}static normalizeHeight(t){const e=parseFloat(t);return Number.isFinite(e)?Math.min(60,Math.max(24,e)):Post.defaultHeight}}
// Removed presets, and the standard position each one opens with now.
Post.retiredPolePositions={FDOTStreetMastLeft:"Left",FDOTStreetMastRight:"Right",FDOTStreetBracketLeft:"Left",FDOTStreetBracketRight:"Right"},Post.prototype.polePositions=["Left","Right","Overhead","Rural","Center"],Post.prototype.colors=["Silver","Black","Brown","Red"],Post.prototype.defaultThickness=1,Post.prototype.normalizeAlignmentGuideSpacing=function(t){const e=Post.prototype.defaultAlignmentGuideSpacing||4,s="string"==typeof t?parseFloat(t):Number(t);return Number.isFinite(s)?Math.min(15,Math.max(1,s)):e},Post.prototype.normalizeAlignmentGuidePhase=function(t,e=this.alignmentGuideSpacing){const s=this.normalizeAlignmentGuideSpacing(e),i=Post.prototype.defaultAlignmentGuidePhase||0,n="string"==typeof t?parseFloat(t):Number(t);return Number.isFinite(n)?Math.min(s,Math.max(0,n)):Math.min(s,Math.max(0,i))},Post.prototype.defaultAlignmentGuideSpacing=4,Post.prototype.defaultAlignmentGuidePhase=0,Post.pendingDefaults=[];
