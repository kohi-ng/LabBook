import {
  getGlobalAIConfig,
  listUsersForAIAdmin,
  saveGlobalAIConfig,
  setUserAIAccess
} from "../../data/ai-access.js";
import { AI_MODELS } from "../../ai/models.js";
import { normalizeText } from "../search-modal.js";
import { clear, h, svgIcon, toast } from "../dom.js";

function formatLoginTime(value) {
  if (!value) return "Chưa rõ";
  let date = null;
  if (typeof value.toDate === "function") date = value.toDate();
  else if (typeof value === "string" || value instanceof Date) date = new Date(value);
  if (!date || Number.isNaN(date.getTime())) return "Chưa rõ";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  } catch {
    return date.toLocaleString("vi-VN");
  }
}

function renderAvatar(user) {
  const initial = (user.displayName || user.email || "U").trim().charAt(0).toUpperCase();
  const wrap = h("span", { class: "ai-user-avatar", "aria-hidden": "true" });
  if (user.photoURL) {
    const img = h("img", {
      src: user.photoURL,
      alt: "",
      referrerpolicy: "no-referrer"
    });
    img.addEventListener("error", () => {
      clear(wrap);
      wrap.textContent = initial;
    });
    wrap.append(img);
  } else {
    wrap.textContent = initial;
  }
  return wrap;
}

export function renderAIAccessAdmin(currentUser) {
  let users = [];
  let loadingUsers = true;
  let usersError = null;
  let filterMode = "all";
  let searchQuery = "";
  let savingConfig = false;
  const updatingUids = new Set();

  const root = h("section", {
    class: "admin-ai-access",
    "aria-label": "Quản trị Trợ lý AI và phân quyền"
  });

  // --- Phần 1: Cấu hình AI toàn cục (app_config/ai) ---
  const globalEnabledInput = h("input", {
    id: "ai-global-enabled",
    type: "checkbox",
    class: "ai-switch-input"
  });
  const globalEnabledStatus = h("span", {
    class: "ai-switch-caption",
    text: "Đang tải..."
  });
  const modelSelect = h("select", {
    id: "ai-default-model",
    class: "admin-filter-control",
    "aria-label": "Model mặc định"
  }, ...AI_MODELS.map(model => h("option", {
    value: model.id,
    text: `${model.label} (${model.tier})`
  })));
  const instructionInput = h("textarea", {
    id: "ai-system-instruction",
    class: "ai-config-textarea",
    rows: "4",
    placeholder: "Ví dụ: Luôn giải thích theo chương trình Hóa phân tích đại học, ưu tiên dùng ký hiệu IUPAC..."
  });
  const saveConfigButton = h("button", {
    class: "primary-button",
    type: "button",
    text: "Lưu cấu hình AI",
    onClick: () => { void handleSaveConfig(); }
  });
  const configStatus = h("span", { class: "ai-config-status", role: "status" });

  globalEnabledInput.addEventListener("change", () => {
    globalEnabledStatus.textContent = globalEnabledInput.checked
      ? "Đang bật AI cho các tài khoản được cấp quyền"
      : "Đang tạm tắt AI trên toàn hệ thống";
  });

  const configCard = h("section", {
    class: "ai-admin-card",
    "aria-labelledby": "ai-global-config-title"
  },
  h("div", { class: "ai-admin-card-head" },
    h("div", {},
      h("h2", { id: "ai-global-config-title", text: "Cấu hình AI toàn cục" }),
      h("p", {
        class: "ai-admin-card-sub",
        text: "Lưu tại app_config/ai. Áp dụng chung cho toàn bộ người dùng có quyền sử dụng AI."
      })),
    h("label", { class: "ai-switch-control", for: "ai-global-enabled" },
      globalEnabledInput,
      h("span", { class: "ai-switch-track", "aria-hidden": "true" }),
      globalEnabledStatus)),
  h("div", { class: "ai-config-grid" },
    h("label", { class: "ai-field" },
      h("span", { class: "ai-field-label", text: "Model mặc định" }),
      modelSelect),
    h("label", { class: "ai-field ai-field-full" },
      h("span", { class: "ai-field-label", text: "System Instruction bổ sung (tùy chọn)" }),
      instructionInput)),
  h("div", { class: "ai-config-actions" },
    saveConfigButton,
    configStatus));

  async function loadConfig() {
    saveConfigButton.disabled = true;
    try {
      const config = await getGlobalAIConfig({ forceRefresh: true });
      globalEnabledInput.checked = config.enabled;
      globalEnabledStatus.textContent = config.enabled
        ? "Đang bật AI cho các tài khoản được cấp quyền"
        : "Đang tạm tắt AI trên toàn hệ thống";
      modelSelect.value = config.defaultModel;
      instructionInput.value = config.systemInstruction || "";
      configStatus.textContent = "";
    } catch (error) {
      configStatus.textContent = error.message || "Không tải được cấu hình AI.";
    } finally {
      saveConfigButton.disabled = false;
    }
  }

  async function handleSaveConfig() {
    if (savingConfig) return;
    savingConfig = true;
    saveConfigButton.disabled = true;
    saveConfigButton.textContent = "Đang lưu...";
    configStatus.textContent = "";
    try {
      await saveGlobalAIConfig({
        enabled: globalEnabledInput.checked,
        defaultModel: modelSelect.value,
        systemInstruction: instructionInput.value
      }, currentUser);
      configStatus.textContent = "Đã lưu cấu hình AI.";
      toast("Đã cập nhật cấu hình AI toàn cục.");
    } catch (error) {
      configStatus.textContent = error.message || "Không thể lưu cấu hình AI.";
      toast(error.message || "Không thể lưu cấu hình AI.");
    } finally {
      savingConfig = false;
      saveConfigButton.disabled = false;
      saveConfigButton.textContent = "Lưu cấu hình AI";
    }
  }

  // --- Phần 2: Danh sách tài khoản (admin & student) ---
  const summaryStats = h("div", { class: "ai-user-stats", "aria-live": "polite" });
  const searchInput = h("input", {
    class: "admin-filter-control",
    type: "search",
    placeholder: "Tìm theo tên hoặc email...",
    "aria-label": "Tìm tài khoản theo tên hoặc email",
    onInput: event => {
      searchQuery = event.target.value;
      renderUsers();
    }
  });
  const filterSelect = h("select", {
    class: "admin-filter-control",
    "aria-label": "Lọc trạng thái quyền AI",
    onChange: event => {
      filterMode = event.target.value;
      renderUsers();
    }
  },
  h("option", { value: "all", text: "Tất cả tài khoản" }),
  h("option", { value: "enabled", text: "Đã cấp quyền AI" }),
  h("option", { value: "disabled", text: "Chưa cấp quyền" }));

  const reloadUsersButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Tải lại",
    onClick: () => { void loadUsers(); }
  });

  const userList = h("div", { class: "ai-user-list", "aria-live": "polite" });

  function renderStats() {
    clear(summaryStats);
    const total = users.length;
    const enabledStudents = users.filter(item => !item.isAdmin && item.aiEnabled).length;
    const totalStudents = users.filter(item => !item.isAdmin).length;
    summaryStats.append(
      h("span", { class: "ai-stat-pill", text: `Tổng: ${total}` }),
      h("span", { class: "ai-stat-pill ai-stat-pill-ok", text: `Student có AI: ${enabledStudents}/${totalStudents}` })
    );
  }

  async function toggleStudentAI(user, nextEnabled, noteValue) {
    if (user.isAdmin || updatingUids.has(user.uid)) return;
    updatingUids.add(user.uid);
    renderUsers();
    try {
      await setUserAIAccess(user.uid, {
        aiEnabled: nextEnabled,
        aiNote: noteValue
      });
      user.aiEnabled = nextEnabled;
      if (typeof noteValue === "string") user.aiNote = noteValue.trim();
      toast(nextEnabled
        ? `Đã cấp quyền AI cho ${user.displayName || user.email || user.uid}.`
        : `Đã thu hồi quyền AI của ${user.displayName || user.email || user.uid}.`);
    } catch (error) {
      toast(error.message || "Không thể cập nhật quyền AI.");
    } finally {
      updatingUids.delete(user.uid);
      renderStats();
      renderUsers();
    }
  }

  function renderUserRow(user) {
    const busy = updatingUids.has(user.uid);
    const noteInput = !user.isAdmin
      ? h("input", {
        class: "ai-user-note-input",
        type: "text",
        value: user.aiNote || "",
        maxlength: "120",
        placeholder: "Ghi chú ngắn (tùy chọn)...",
        "aria-label": `Ghi chú quyền AI cho ${user.displayName || user.email || user.uid}`,
        disabled: busy,
        onChange: event => {
          void toggleStudentAI(user, user.aiEnabled, event.target.value);
        }
      })
      : null;

    let control;
    if (user.isAdmin) {
      control = h("span", {
        class: "ai-admin-lock-badge",
        title: "Quản trị viên mặc định luôn có quyền sử dụng AI"
      },
      svgIcon("lock", { size: 14 }),
      h("span", { text: "Mặc định bật" }));
    } else {
      const switchId = `ai-user-switch-${user.uid}`;
      const checkbox = h("input", {
        id: switchId,
        type: "checkbox",
        class: "ai-switch-input",
        checked: user.aiEnabled,
        disabled: busy,
        onChange: event => {
          void toggleStudentAI(user, event.target.checked, noteInput?.value ?? user.aiNote);
        }
      });
      control = h("label", { class: "ai-switch-control", for: switchId },
        checkbox,
        h("span", { class: "ai-switch-track", "aria-hidden": "true" }),
        h("span", {
          class: "ai-switch-caption",
          text: busy ? "Đang lưu..." : (user.aiEnabled ? "Đã cấp" : "Chưa cấp")
        }));
    }

    return h("article", {
      class: `ai-user-row${user.isAdmin ? " is-admin" : ""}${user.aiEnabled ? " is-enabled" : ""}`
    },
    h("div", { class: "ai-user-main" },
      renderAvatar(user),
      h("div", { class: "ai-user-info" },
        h("div", { class: "ai-user-title-line" },
          h("strong", { text: user.displayName || "Chưa đặt tên" }),
          h("span", {
            class: `role-badge${user.isAdmin ? " role-badge-admin" : " role-badge-student"}`,
            text: user.role
          })),
        h("p", { class: "ai-user-email", text: user.email || user.uid }),
        h("p", {
          class: "ai-user-meta",
          text: `Đăng nhập gần nhất: ${formatLoginTime(user.lastLoginAt)}`
        }),
        noteInput)),
    h("div", { class: "ai-user-control" }, control));
  }

  function renderUsers() {
    clear(userList);
    if (loadingUsers) {
      userList.append(h("p", { class: "admin-state-message", role: "status", text: "Đang tải danh sách tài khoản..." }));
      return;
    }
    if (usersError) {
      userList.append(h("div", { class: "empty-state admin-empty", role: "alert" },
        h("p", { text: usersError.message || "Không thể tải danh sách tài khoản." }),
        h("button", {
          class: "secondary-button",
          type: "button",
          text: "Thử lại",
          onClick: () => { void loadUsers(); }
        })));
      return;
    }
    if (!users.length) {
      userList.append(h("p", { class: "admin-state-message", text: "Chưa có tài khoản nào đăng nhập hệ thống." }));
      return;
    }

    const query = normalizeText(searchQuery.trim());
    const visible = users.filter(user => {
      if (filterMode === "enabled" && !user.aiEnabled) return false;
      if (filterMode === "disabled" && user.aiEnabled) return false;
      if (!query) return true;
      return [user.displayName, user.email, user.uid, user.aiNote]
        .some(value => normalizeText(value).includes(query));
    });

    if (!visible.length) {
      userList.append(h("p", { class: "admin-state-message", text: "Không tìm thấy tài khoản phù hợp với bộ lọc." }));
      return;
    }

    for (const user of visible) {
      userList.append(renderUserRow(user));
    }
  }

  async function loadUsers() {
    loadingUsers = true;
    usersError = null;
    renderUsers();
    try {
      users = await listUsersForAIAdmin();
    } catch (error) {
      usersError = error;
    } finally {
      loadingUsers = false;
      renderStats();
      renderUsers();
    }
  }

  const usersCard = h("section", {
    class: "ai-admin-card",
    "aria-labelledby": "ai-users-access-title"
  },
  h("div", { class: "ai-admin-card-head" },
    h("div", {},
      h("h2", { id: "ai-users-access-title", text: "Phân quyền AI theo tài khoản" }),
      h("p", {
        class: "ai-admin-card-sub",
        text: "Chỉ có 2 vai trò: admin (mặc định bật) và student (cấp/thu hồi từng tài khoản)."
      })),
    reloadUsersButton),
  summaryStats,
  h("div", { class: "ai-users-filters" }, searchInput, filterSelect),
  userList);

  root.append(configCard, usersCard);
  void loadConfig();
  void loadUsers();
  return root;
}
