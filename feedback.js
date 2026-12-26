export function createFeedbackController({
  webhookUrl,
  cooldownMs = 15000,
  maxImageBytes = 8 * 1024 * 1024,
  getContext = () => ({})
} = {}) {
  let lastSentAt = 0;
  let selectedFile = null;
  let previewObjectUrl = null;

  const backdrop = document.createElement('div');
  backdrop.style.cssText = [
    'position:fixed',
    'inset:0',
    'display:none',
    'align-items:center',
    'justify-content:center',
    'padding:20px',
    'background:rgba(2,6,23,0.82)',
    'backdrop-filter:blur(4px)',
    'font-family:system-ui,sans-serif',
    'z-index:60'
  ].join(';');
  document.body.appendChild(backdrop);

  const card = document.createElement('div');
  card.style.cssText = [
    'width:100%',
    'max-width:470px',
    'max-height:90vh',
    'overflow-y:auto',
    'background:#0f172a',
    'color:#f8fafc',
    'border:1px solid rgba(148,163,184,0.28)',
    'border-radius:14px',
    'padding:20px 22px',
    'box-shadow:0 20px 45px rgba(0,0,0,0.6)',
    'display:flex',
    'flex-direction:column',
    'gap:12px'
  ].join(';');

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:12px;';
  header.innerHTML =
    '<div>' +
    '<div style="font-size:18px;font-weight:800;">Send Feedback</div>' +
    '<div style="font-size:12px;color:#94a3b8;margin-top:2px;">Report bugs, request features, or suggest fixes with a screenshot</div>' +
    '</div>';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '✕';
  closeBtn.style.cssText =
    'border:none;background:rgba(30,41,59,0.9);color:#cbd5e1;width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:14px;font-weight:700;flex-shrink:0;';
  header.appendChild(closeBtn);

  const form = document.createElement('form');
  form.style.cssText = 'display:flex;flex-direction:column;gap:11px;';

  const categoryLabel = document.createElement('label');
  categoryLabel.style.cssText = 'display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#cbd5e1;';
  categoryLabel.textContent = 'Feedback Type';

  const categorySelect = document.createElement('select');
  categorySelect.style.cssText =
    'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:8px 10px;font-size:13px;';
  [
    { value: 'Bug Report', label: 'Bug Report (Something broken or glitched)' },
    { value: 'Feature Request', label: 'New Feature / Addition (Cars, maps, modes)' },
    { value: 'Fix & Balance', label: 'Fix / Physics / Performance Tweaks' },
    { value: 'General Feedback', label: 'General Feedback' }
  ].forEach((item) => {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    categorySelect.appendChild(opt);
  });
  categoryLabel.appendChild(categorySelect);

  const authorLabel = document.createElement('label');
  authorLabel.style.cssText = 'display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#cbd5e1;';
  authorLabel.textContent = 'Your Name / Discord Tag (Optional)';

  const authorInput = document.createElement('input');
  authorInput.type = 'text';
  authorInput.maxLength = 60;
  authorInput.placeholder = 'e.g. Alex or alex#0001';
  authorInput.style.cssText =
    'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:8px 10px;font-size:13px;';
  authorLabel.appendChild(authorInput);

  const messageLabel = document.createElement('label');
  messageLabel.style.cssText = 'display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#cbd5e1;';
  messageLabel.textContent = 'Details *';

  const messageTextarea = document.createElement('textarea');
  messageTextarea.required = true;
  messageTextarea.rows = 4;
  messageTextarea.maxLength = 1400;
  messageTextarea.placeholder = 'Describe the bug, what you want added, or what needs fixing...';
  messageTextarea.style.cssText =
    'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:9px 10px;font-size:13px;resize:vertical;font-family:inherit;';
  messageLabel.appendChild(messageTextarea);

  // Image attachment controls
  const imageSection = document.createElement('div');
  imageSection.style.cssText = 'display:flex;flex-direction:column;gap:6px;';

  const imageTopRow = document.createElement('div');
  imageTopRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';

  const imageTitle = document.createElement('span');
  imageTitle.textContent = 'Screenshot / Image (Optional)';
  imageTitle.style.cssText = 'font-size:12px;font-weight:700;color:#cbd5e1;';

  const imageControls = document.createElement('div');
  imageControls.style.cssText = 'display:flex;align-items:center;gap:6px;';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
  fileInput.style.display = 'none';

  const chooseImageBtn = document.createElement('button');
  chooseImageBtn.type = 'button';
  chooseImageBtn.textContent = 'Choose Image';
  chooseImageBtn.style.cssText =
    'border:1px solid #475569;border-radius:7px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer;background:#1e293b;color:#f8fafc;';
  chooseImageBtn.addEventListener('click', () => fileInput.click());

  const removeImageBtn = document.createElement('button');
  removeImageBtn.type = 'button';
  removeImageBtn.textContent = 'Remove';
  removeImageBtn.style.cssText =
    'display:none;border:none;border-radius:7px;padding:5px 9px;font-size:12px;font-weight:600;cursor:pointer;background:#7f1d1d;color:#fecaca;';

  imageControls.append(chooseImageBtn, removeImageBtn);
  imageTopRow.append(imageTitle, imageControls);

  const previewBox = document.createElement('div');
  previewBox.style.cssText = [
    'display:none',
    'align-items:center',
    'gap:10px',
    'background:#1e293b',
    'border:1px solid #334155',
    'border-radius:8px',
    'padding:8px'
  ].join(';');

  const previewImg = document.createElement('img');
  previewImg.alt = 'Selected preview';
  previewImg.style.cssText =
    'width:64px;height:44px;object-fit:cover;border-radius:6px;background:#0f172a;flex-shrink:0;';

  const previewMeta = document.createElement('div');
  previewMeta.style.cssText =
    'font-size:11px;color:#cbd5e1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

  previewBox.append(previewImg, previewMeta);
  imageSection.append(imageTopRow, fileInput, previewBox);

  const statusEl = document.createElement('div');
  statusEl.style.cssText = 'min-height:18px;font-size:12px;font-weight:600;color:#94a3b8;';

  const actionsRow = document.createElement('div');
  actionsRow.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:4px;';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.style.cssText =
    'border:none;border-radius:8px;padding:9px 14px;font-size:13px;font-weight:700;cursor:pointer;background:#334155;color:#f8fafc;';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.textContent = 'Send to Discord';
  submitBtn.style.cssText =
    'border:none;border-radius:8px;padding:9px 16px;font-size:13px;font-weight:700;cursor:pointer;background:#2563eb;color:#fff;';

  actionsRow.append(cancelBtn, submitBtn);
  form.append(categoryLabel, authorLabel, messageLabel, imageSection, statusEl, actionsRow);
  card.append(header, form);
  backdrop.appendChild(card);

  function clearSelectedImage() {
    selectedFile = null;
    fileInput.value = '';
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
    previewImg.removeAttribute('src');
    previewMeta.textContent = '';
    previewBox.style.display = 'none';
    removeImageBtn.style.display = 'none';
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      clearSelectedImage();
      return;
    }

    if (!file.type.startsWith('image/')) {
      clearSelectedImage();
      statusEl.style.color = '#f87171';
      statusEl.textContent = 'Please select a valid image file (PNG, JPG, WEBP, GIF).';
      return;
    }

    if (file.size > maxImageBytes) {
      clearSelectedImage();
      const mbLimit = (maxImageBytes / (1024 * 1024)).toFixed(0);
      statusEl.style.color = '#f87171';
      statusEl.textContent = `Image is too large. Max size is ${mbLimit}MB.`;
      return;
    }

    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    selectedFile = file;
    previewObjectUrl = URL.createObjectURL(file);
    previewImg.src = previewObjectUrl;
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    previewMeta.textContent = `${file.name} (${sizeKb} KB)`;
    previewBox.style.display = 'flex';
    removeImageBtn.style.display = 'inline-block';
    statusEl.style.color = '#94a3b8';
    statusEl.textContent = '';
  });

  removeImageBtn.addEventListener('click', () => {
    clearSelectedImage();
  });

  function open() {
    statusEl.textContent = '';
    statusEl.style.color = '#94a3b8';
    backdrop.style.display = 'flex';
    setTimeout(() => messageTextarea.focus(), 20);
  }

  function close() {
    backdrop.style.display = 'none';
  }

  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = messageTextarea.value.trim();
    if (!text) {
      statusEl.style.color = '#f87171';
      statusEl.textContent = 'Please enter your feedback details first.';
      return;
    }

    if (!webhookUrl || webhookUrl.includes('YOUR_WEBHOOK_ID')) {
      statusEl.style.color = '#fbbf24';
      statusEl.textContent = 'Webhook URL is not configured yet in main.js.';
      return;
    }

    const nowMs = Date.now();
    const remainingSec = Math.ceil((cooldownMs - (nowMs - lastSentAt)) / 1000);
    if (remainingSec > 0) {
      statusEl.style.color = '#fbbf24';
      statusEl.textContent = `Please wait ${remainingSec}s before sending another feedback.`;
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';
    statusEl.style.color = '#94a3b8';
    statusEl.textContent = selectedFile
      ? 'Uploading feedback and image to Discord...'
      : 'Sending feedback to Discord...';

    const category = categorySelect.value;
    const sender = authorInput.value.trim() || 'Anonymous Player';
    const ctx = getContext() || {};
    const colorMap = {
      'Bug Report': 0xef4444,
      'Feature Request': 0x8b5cf6,
      'Fix & Balance': 0xf59e0b,
      'General Feedback': 0x3b82f6
    };

    const safeFileName = selectedFile
      ? selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'screenshot.png'
      : null;

    const embed = {
      title: `New ${category}`,
      color: colorMap[category] || 0x3b82f6,
      description: text,
      fields: [
        { name: 'Player', value: sender, inline: true },
        { name: 'Map', value: String(ctx.mapName || 'Unknown'), inline: true },
        { name: 'Graphics', value: String(ctx.graphics || 'LOW').toUpperCase(), inline: true },
        { name: 'Viewport', value: String(ctx.viewport || `${window.innerWidth}x${window.innerHeight}`), inline: true }
      ],
      timestamp: new Date().toISOString()
    };

    if (safeFileName) {
      embed.image = { url: `attachment://${safeFileName}` };
    }

    const jsonPayload = {
      username: 'Drift & Stunt 3D Feedback',
      embeds: [embed]
    };

    try {
      let res;
      if (selectedFile && safeFileName) {
        const formData = new FormData();
        formData.append('payload_json', JSON.stringify(jsonPayload));
        formData.append('files[0]', selectedFile, safeFileName);
        res = await fetch(webhookUrl, {
          method: 'POST',
          body: formData
        });
      } else {
        res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(jsonPayload)
        });
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      lastSentAt = Date.now();
      messageTextarea.value = '';
      clearSelectedImage();
      statusEl.style.color = '#4ade80';
      statusEl.textContent = 'Sent! Thanks for helping improve the game.';
    } catch (err) {
      statusEl.style.color = '#f87171';
      statusEl.textContent = `Failed to send (${err.message || 'Network error'}). Check Webhook URL.`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send to Discord';
    }
  });

  return {
    open,
    close
  };
}