// =========================================================
// Built-in Offline Animated SVG Exercise Form Demonstrations
// + Local Attached Video Playback Slot (IndexedDB)
// =========================================================

const ExerciseVisuals = {
  // Returns a crisp animated dark-athletic SVG demonstrating exact biomechanics & lumbar safety
  renderSvg(visualId) {
    const id = visualId || 'cardio_walk';
    switch (id) {
      case 'floor_press':
      case 'floor_triceps_v2':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="98" x2="244" y2="98" stroke="#2D384D" stroke-width="3" stroke-linecap="round"/>
          <!-- Supine body on mat (bent knees lumbar-safe) -->
          <circle cx="54" cy="84" r="10" fill="#94A3B8"/>
          <line x1="65" y1="88" x2="142" y2="88" stroke="#E2E8F0" stroke-width="10" stroke-linecap="round"/>
          <polyline points="142,88 176,62 204,95" fill="none" stroke="#94A3B8" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Moving pressing arm + dumbbell -->
          <g class="${id === 'floor_press' ? 'anim-press' : 'anim-triceps'}">
            <line x1="92" y1="84" x2="92" y2="42" stroke="#FF5A1F" stroke-width="7" stroke-linecap="round"/>
            <rect x="76" y="32" width="32" height="10" rx="4" fill="#C8FF2E"/>
            <circle cx="76" cy="37" r="6" fill="#C8FF2E"/>
            <circle cx="108" cy="37" r="6" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">${id === 'floor_press' ? '屈膝护腰 · 肘微内收45°稳推' : '大臂垂直固定 · 小臂慢下慢起'}</text>
        </svg>`;

      case 'incline_pushup':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="100" x2="244" y2="100" stroke="#2D384D" stroke-width="3"/>
          <rect x="172" y="54" width="58" height="46" rx="4" fill="#1E293B" stroke="#334155" stroke-width="2"/>
          <g class="anim-pushup">
            <circle cx="162" cy="40" r="9" fill="#94A3B8"/>
            <line x1="154" y1="47" x2="64" y2="96" stroke="#E2E8F0" stroke-width="9" stroke-linecap="round"/>
            <line x1="146" y1="53" x2="176" y2="56" stroke="#FF5A1F" stroke-width="7" stroke-linecap="round"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">身体成直线收腹 · 扶稳桌沿不塌腰</text>
        </svg>`;

      case 'shoulder_press':
      case 'lat_raise':
      case 'bicep_curl':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="102" x2="244" y2="102" stroke="#2D384D" stroke-width="3"/>
          <!-- Supported Chair -->
          <rect x="92" y="42" width="8" height="60" rx="3" fill="#334155"/>
          <rect x="96" y="76" width="44" height="7" rx="3" fill="#334155"/>
          <line x1="134" y1="83" x2="134" y2="102" stroke="#334155" stroke-width="5"/>
          <!-- Seated torso flush against backrest -->
          <circle cx="114" cy="34" r="9" fill="#94A3B8"/>
          <line x1="110" y1="44" x2="110" y2="75" stroke="#E2E8F0" stroke-width="10" stroke-linecap="round"/>
          <polyline points="112,75 148,75 152,100" fill="none" stroke="#94A3B8" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          <g class="${id === 'shoulder_press' ? 'anim-press' : (id === 'lat_raise' ? 'anim-raise' : 'anim-curl')}">
            <line x1="116" y1="50" x2="${id === 'lat_raise' ? 168 : 138}" y2="${id === 'shoulder_press' ? 20 : 52}" stroke="#FF5A1F" stroke-width="7" stroke-linecap="round"/>
            <circle cx="${id === 'lat_raise' ? 172 : 140}" cy="${id === 'shoulder_press' ? 18 : 52}" r="6" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">后背紧贴椅背支撑 · 绝不借力顶腰</text>
        </svg>`;

      case 'one_arm_row':
      case 'rev_fly_seated':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="102" x2="244" y2="102" stroke="#2D384D" stroke-width="3"/>
          <rect x="166" y="60" width="52" height="42" rx="4" fill="#1E293B" stroke="#334155" stroke-width="2"/>
          <circle cx="152" cy="40" r="9" fill="#94A3B8"/>
          <line x1="142" y1="46" x2="90" y2="62" stroke="#E2E8F0" stroke-width="10" stroke-linecap="round"/>
          <line x1="142" y1="48" x2="176" y2="62" stroke="#64748B" stroke-width="6" stroke-linecap="round"/>
          <polyline points="90,62 82,100" fill="none" stroke="#94A3B8" stroke-width="8" stroke-linecap="round"/>
          <g class="anim-row">
            <line x1="132" y1="52" x2="128" y2="86" stroke="#FF5A1F" stroke-width="7" stroke-linecap="round"/>
            <rect x="116" y="84" width="24" height="8" rx="3" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">扶椅稳撑护腰 · 肘向腰际后拉夹背</text>
        </svg>`;

      case 'chair_squat_v2':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="102" x2="244" y2="102" stroke="#2D384D" stroke-width="3"/>
          <rect x="74" y="68" width="38" height="7" rx="3" fill="#334155"/>
          <line x1="78" y1="75" x2="78" y2="102" stroke="#334155" stroke-width="5"/>
          <line x1="108" y1="75" x2="108" y2="102" stroke="#334155" stroke-width="5"/>
          <g class="anim-squat">
            <circle cx="144" cy="30" r="9" fill="#94A3B8"/>
            <line x1="140" y1="40" x2="122" y2="68" stroke="#E2E8F0" stroke-width="10" stroke-linecap="round"/>
            <polyline points="122,68 156,74 148,100" fill="none" stroke="#FF5A1F" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
            <rect x="150" y="42" width="14" height="14" rx="4" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">屁股后坐轻触椅面即起 · 膝与脚尖同向</text>
        </svg>`;

      case 'glute_bridge_v2':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="98" x2="244" y2="98" stroke="#2D384D" stroke-width="3"/>
          <circle cx="56" cy="86" r="9" fill="#94A3B8"/>
          <g class="anim-bridge">
            <line x1="68" y1="90" x2="146" y2="62" stroke="#FF5A1F" stroke-width="10" stroke-linecap="round"/>
            <line x1="146" y1="62" x2="188" y2="95" stroke="#E2E8F0" stroke-width="9" stroke-linecap="round"/>
            <circle cx="142" cy="64" r="6" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">脚跟发力夹臀停2秒 · 绝不反弓腰</text>
        </svg>`;

      case 'standing_calf_v2':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="102" x2="244" y2="102" stroke="#2D384D" stroke-width="3"/>
          <rect x="82" y="50" width="8" height="52" rx="3" fill="#334155"/>
          <g class="anim-calf">
            <circle cx="136" cy="24" r="9" fill="#94A3B8"/>
            <line x1="136" y1="34" x2="136" y2="68" stroke="#E2E8F0" stroke-width="10" stroke-linecap="round"/>
            <line x1="136" y1="44" x2="92" y2="54" stroke="#94A3B8" stroke-width="6" stroke-linecap="round"/>
            <line x1="136" y1="68" x2="136" y2="96" stroke="#FF5A1F" stroke-width="8" stroke-linecap="round"/>
            <circle cx="152" cy="70" r="6" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">扶椅慢踮脚尖停1秒 · 强化下肢稳膝</text>
        </svg>`;

      case 'bird_dog_v2':
      case 'dead_bug_v2':
      case 'side_lying_leg_v2':
      case 'wall_sit_plank':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="98" x2="244" y2="98" stroke="#2D384D" stroke-width="3"/>
          <circle cx="176" cy="54" r="9" fill="#94A3B8"/>
          <line x1="164" y1="60" x2="92" y2="62" stroke="#E2E8F0" stroke-width="10" stroke-linecap="round"/>
          <line x1="158" y1="64" x2="158" y2="96" stroke="#94A3B8" stroke-width="7" stroke-linecap="round"/>
          <line x1="96" y1="64" x2="96" y2="96" stroke="#94A3B8" stroke-width="7" stroke-linecap="round"/>
          <g class="anim-core">
            <line x1="168" y1="58" x2="220" y2="56" stroke="#C8FF2E" stroke-width="7" stroke-linecap="round"/>
            <line x1="90" y1="62" x2="36" y2="60" stroke="#FF5A1F" stroke-width="7" stroke-linecap="round"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">核心收紧保持脊柱中立 · 慢控零晃腰</text>
        </svg>`;

      case 'cardio_boxing':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="102" x2="244" y2="102" stroke="#2D384D" stroke-width="3"/>
          <circle cx="118" cy="28" r="10" fill="#94A3B8"/>
          <line x1="118" y1="40" x2="118" y2="72" stroke="#E2E8F0" stroke-width="11" stroke-linecap="round"/>
          <line x1="114" y1="72" x2="100" y2="100" stroke="#94A3B8" stroke-width="8" stroke-linecap="round"/>
          <line x1="122" y1="72" x2="138" y2="100" stroke="#94A3B8" stroke-width="8" stroke-linecap="round"/>
          <g class="anim-punch">
            <line x1="122" y1="48" x2="184" y2="42" stroke="#FF5A1F" stroke-width="8" stroke-linecap="round"/>
            <circle cx="190" cy="42" r="8" fill="#C8FF2E"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">1平米站姿出拳燃脂 · 无跳跃零伤膝</text>
        </svg>`;

      case 'kegel':
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <circle cx="130" cy="60" r="34" fill="rgba(34,211,238,0.12)" stroke="#22D3EE" stroke-width="3" class="anim-breathe"/>
          <circle cx="130" cy="60" r="16" fill="rgba(200,255,46,0.22)" stroke="#C8FF2E" stroke-width="2" class="anim-breathe"/>
          <text x="14" y="18" fill="#22D3EE" font-size="10" font-weight="700">跟随语音轻收慢放 · 自然呼吸不憋气</text>
        </svg>`;

      default: // cardio_walk
        return `<svg viewBox="0 0 260 118" class="form-svg">
          <line x1="16" y1="102" x2="244" y2="102" stroke="#2D384D" stroke-width="3"/>
          <circle cx="128" cy="28" r="10" fill="#94A3B8"/>
          <line x1="128" y1="40" x2="128" y2="70" stroke="#E2E8F0" stroke-width="11" stroke-linecap="round"/>
          <g class="anim-walk-l">
            <polyline points="128,70 148,78 144,100" fill="none" stroke="#FF5A1F" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
            <line x1="128" y1="48" x2="102" y2="62" stroke="#C8FF2E" stroke-width="7" stroke-linecap="round"/>
          </g>
          <g class="anim-walk-r">
            <polyline points="128,70 112,84 114,100" fill="none" stroke="#94A3B8" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
            <line x1="128" y1="48" x2="154" y2="58" stroke="#94A3B8" stroke-width="7" stroke-linecap="round"/>
          </g>
          <text x="14" y="18" fill="#C8FF2E" font-size="10" font-weight="700">1平米瑜伽垫原地高抬膝摆臂 · 护膝刷脂</text>
        </svg>`;
    }
  },

  // Hydrates a visual slot with user's custom local MP4 if imported, else renders animated SVG
  async renderInto(containerEl, visualId) {
    if (!containerEl) return;
    const key = 'video_' + visualId;
    try {
      const url = await MediaStore.getUrl(key);
      if (url) {
        containerEl.innerHTML = `<video src="${url}" autoplay loop muted playsinline controls class="embedded-form-video"></video>`;
        return;
      }
    } catch (e) {}
    containerEl.innerHTML = this.renderSvg(visualId);
  }
};

window.ExerciseVisuals = ExerciseVisuals;
