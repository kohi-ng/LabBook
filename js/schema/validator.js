import { MAX_UNIT_BYTES, SCHEMA_VERSION } from "../config/constants.js";

const KNOWN_MODES = new Set(["lecture", "practice", "assignment", "sop"]);
const RESERVED_MODES = new Set(["cyberbook", "test", "highend_test", "ebook_outsource"]);
const KNOWN_BLOCKS = new Set([
  "text",
  "callout",
  "formula",
  "steps",
  "quiz",
  "image",
  "qa_reveal",
  "tabs_group",
  "key_points"
]);
const SAFE_SLUG = /^[a-z0-9-]+$/;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function cloneJson(value) {
  const serialized = JSON.stringify(value);
  if (typeof serialized !== "string") throw new TypeError("Dữ liệu không thể chuyển thành JSON.");
  return JSON.parse(serialized);
}

function checkSlug(value, path, errors, min = 1, max = 80) {
  if (typeof value !== "string" || value.length < min || value.length > max || !SAFE_SLUG.test(value)) {
    errors.push({
      path,
      message: `Giá trị phải là slug gồm chữ thường, số hoặc dấu gạch ngang, dài ${min}–${max} ký tự.`
    });
  }
}

function validateOptionalString(object, key, path, errors, { nonEmpty = false, maxLength = Infinity } = {}) {
  if (!Object.hasOwn(object, key)) return;
  const value = object[key];
  if (typeof value !== "string" || (nonEmpty && !isNonEmptyString(value))) {
    errors.push({ path, message: "Giá trị phải là chuỗi hợp lệ." });
  } else if (value.length > maxLength) {
    errors.push({ path, message: `Chuỗi không được dài quá ${maxLength} ký tự.` });
  }
}

function validateTaxonomy(value, path, errors) {
  if (!isRecord(value)) {
    errors.push({ path, message: "Phải là một object có mã và tiêu đề." });
    return;
  }
  checkAdditionalProperties(value, ["id", "title", "order"], path, errors);
  checkSlug(value.id, `${path}.id`, errors);
  if (!isNonEmptyString(value.title)) {
    errors.push({ path: `${path}.title`, message: "Tiêu đề không được để trống." });
  }
  if (Object.hasOwn(value, "order") && (typeof value.order !== "number" || !Number.isFinite(value.order))) {
    errors.push({ path: `${path}.order`, message: "Thứ tự phải là một số hữu hạn." });
  }
}

function checkAdditionalProperties(value, allowed, path, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      errors.push({
        path: `${path}.${key}`,
        message: "Thuộc tính này không được hỗ trợ ở phiên bản schema hiện tại."
      });
    }
  }
}

function validateImageSource(src, path, errors) {
  if (typeof src !== "string" || src.length === 0) {
    errors.push({ path, message: "Nguồn ảnh phải là URL HTTPS hoặc đường dẫn tương đối an toàn." });
    return;
  }
  if (/\s/.test(src)) {
    errors.push({ path, message: "Nguồn ảnh không được chứa khoảng trắng; hãy mã hóa khoảng trắng trong URL." });
    return;
  }
  if (/^(javascript|data|vbscript):/i.test(src.trim())) {
    errors.push({ path, message: "Nguồn ảnh chứa giao thức nguy hiểm." });
    return;
  }
  if (src.startsWith("/") || src.includes("..") || src.startsWith("\\") || src.startsWith("//")) {
    errors.push({ path, message: "Nguồn ảnh không được là đường dẫn tuyệt đối hoặc chứa '..'." });
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) {
    try {
      const parsed = new URL(src);
      if (parsed.protocol !== "https:" || !parsed.hostname) throw new Error("invalid");
    } catch {
      errors.push({ path, message: "URL ảnh chỉ được dùng HTTPS hợp lệ." });
    }
  }
}

function validateBlock(block, path, errors, warnings) {
  if (!isRecord(block)) {
    errors.push({ path, message: "Khối nội dung phải là một object." });
    return;
  }
  if (!isNonEmptyString(block.type)) {
    errors.push({ path: `${path}.type`, message: "Thiếu loại khối nội dung." });
    return;
  }
  if (Object.hasOwn(block, "id") && !isNonEmptyString(block.id)) {
    errors.push({ path: `${path}.id`, message: "Mã khối phải là chuỗi không rỗng." });
  }

  if (!KNOWN_BLOCKS.has(block.type)) {
    warnings.push({
      path: `${path}.type`,
      message: `Khối "${block.type}" chưa được trình chiếu ở v1; sẽ dùng thẻ dự phòng an toàn.`
    });
    return;
  }

  switch (block.type) {
    case "text":
      if (typeof block.body !== "string") errors.push({ path: `${path}.body`, message: "Nội dung phải là chuỗi." });
      break;
    case "callout":
      if (!["info", "warn", "note"].includes(block.tone)) {
        errors.push({ path: `${path}.tone`, message: "Loại ghi chú phải là info, warn hoặc note." });
      }
      if (typeof block.body !== "string") errors.push({ path: `${path}.body`, message: "Nội dung phải là chuỗi." });
      validateOptionalString(block, "title", `${path}.title`, errors);
      break;
    case "formula":
      if (typeof block.latex !== "string") errors.push({ path: `${path}.latex`, message: "Công thức phải là chuỗi." });
      validateOptionalString(block, "caption", `${path}.caption`, errors);
      break;
    case "steps":
      validateOptionalString(block, "title", `${path}.title`, errors);
      if (!Array.isArray(block.items) || block.items.length === 0) {
        errors.push({ path: `${path}.items`, message: "Danh sách thao tác phải có ít nhất một mục." });
        break;
      }
      block.items.forEach((item, index) => {
        const itemPath = `${path}.items[${index}]`;
        if (!isRecord(item)) {
          errors.push({ path: itemPath, message: "Thao tác phải là một object." });
          return;
        }
        checkAdditionalProperties(item, ["label", "text", "note"], itemPath, errors);
        if (typeof item.text !== "string") errors.push({ path: `${itemPath}.text`, message: "Nội dung thao tác phải là chuỗi." });
        validateOptionalString(item, "label", `${itemPath}.label`, errors);
        validateOptionalString(item, "note", `${itemPath}.note`, errors);
      });
      break;
    case "quiz":
      if (typeof block.question !== "string") errors.push({ path: `${path}.question`, message: "Câu hỏi phải là chuỗi." });
      if (!Array.isArray(block.options) || block.options.length < 2) {
        errors.push({ path: `${path}.options`, message: "Câu hỏi phải có ít nhất hai lựa chọn." });
      } else {
        block.options.forEach((option, index) => {
          if (typeof option !== "string") errors.push({ path: `${path}.options[${index}]`, message: "Lựa chọn phải là chuỗi." });
        });
      }
      if (!Number.isInteger(block.answerIndex)) {
        errors.push({ path: `${path}.answerIndex`, message: "Chỉ số đáp án phải là số nguyên." });
      } else if (Array.isArray(block.options) &&
          (block.answerIndex < 0 || block.answerIndex >= block.options.length)) {
        errors.push({
          path: `${path}.answerIndex`,
          message: `Chỉ số đáp án phải nằm trong khoảng 0 đến ${Math.max(0, block.options.length - 1)}.`
        });
      }
      validateOptionalString(block, "explanation", `${path}.explanation`, errors);
      break;
    case "image":
      validateImageSource(block.src, `${path}.src`, errors);
      if (typeof block.alt !== "string") errors.push({ path: `${path}.alt`, message: "Mô tả ảnh phải là chuỗi." });
      validateOptionalString(block, "caption", `${path}.caption`, errors);
      break;
    case "qa_reveal":
      validateOptionalString(block, "label", `${path}.label`, errors);
      if (!isNonEmptyString(block.question)) {
        errors.push({ path: `${path}.question`, message: "Câu hỏi không được để trống." });
      }
      validateOptionalString(block, "hint", `${path}.hint`, errors);
      if (!isNonEmptyString(block.shortAnswer)) {
        errors.push({ path: `${path}.shortAnswer`, message: "Trả lời ngắn không được để trống." });
      }
      validateOptionalString(block, "detail", `${path}.detail`, errors);
      break;
    case "tabs_group":
      validateOptionalString(block, "title", `${path}.title`, errors);
      if (!Array.isArray(block.tabs) || block.tabs.length < 2) {
        errors.push({ path: `${path}.tabs`, message: "Nhóm tab phải có ít nhất hai tab." });
        break;
      }
      block.tabs.forEach((tab, index) => {
        const tabPath = `${path}.tabs[${index}]`;
        if (!isRecord(tab)) {
          errors.push({ path: tabPath, message: "Mỗi tab phải là một object." });
          return;
        }
        checkAdditionalProperties(tab, ["label", "body", "note"], tabPath, errors);
        if (!isNonEmptyString(tab.label)) {
          errors.push({ path: `${tabPath}.label`, message: "Nhãn tab không được để trống." });
        }
        if (typeof tab.body !== "string") {
          errors.push({ path: `${tabPath}.body`, message: "Nội dung tab phải là chuỗi." });
        }
        validateOptionalString(tab, "note", `${tabPath}.note`, errors);
      });
      break;
    case "key_points":
      validateOptionalString(block, "title", `${path}.title`, errors);
      if (!Array.isArray(block.items) || block.items.length === 0) {
        errors.push({ path: `${path}.items`, message: "Danh sách ý chính phải có ít nhất một mục." });
        break;
      }
      block.items.forEach((item, index) => {
        const itemPath = `${path}.items[${index}]`;
        if (!isRecord(item)) {
          errors.push({ path: itemPath, message: "Mỗi ý chính phải là một object." });
          return;
        }
        checkAdditionalProperties(item, ["badge", "heading", "text"], itemPath, errors);
        validateOptionalString(item, "badge", `${itemPath}.badge`, errors);
        if (!isNonEmptyString(item.heading)) {
          errors.push({ path: `${itemPath}.heading`, message: "Tiêu đề ý chính không được để trống." });
        }
        if (typeof item.text !== "string") {
          errors.push({ path: `${itemPath}.text`, message: "Nội dung ý chính phải là chuỗi." });
        }
      });
      break;
  }
}

function validateUnitShape(unit, errors, warnings) {
  if (!isRecord(unit)) {
    errors.push({ path: "$", message: "Dữ liệu unit phải là một object JSON." });
    return;
  }
  checkAdditionalProperties(
    unit,
    ["schemaVersion", "id", "status", "mode", "subject", "chapter", "code", "title",
      "summary", "tags", "order", "sections", "ext", "updatedAt", "updatedBy"],
    "$",
    errors
  );

  if (!Number.isInteger(unit.schemaVersion) || unit.schemaVersion !== SCHEMA_VERSION) {
    errors.push({ path: "schemaVersion", message: `schemaVersion bắt buộc là số nguyên ${SCHEMA_VERSION}.` });
  }
  checkSlug(unit.id, "id", errors, 3, 80);

  if (!Object.hasOwn(unit, "status")) unit.status = "draft";
  if (!["draft", "published"].includes(unit.status)) {
    errors.push({ path: "status", message: 'Trạng thái chỉ được là "draft" hoặc "published".' });
  }

  if (!isNonEmptyString(unit.mode)) {
    errors.push({ path: "mode", message: "Thiếu mode của bài học." });
  } else if (RESERVED_MODES.has(unit.mode)) {
    warnings.push({
      path: "mode",
      message: `Mode "${unit.mode}" dành cho v2; v1 sẽ hiển thị bằng trình chiếu cơ bản.`
    });
  } else if (!KNOWN_MODES.has(unit.mode)) {
    errors.push({ path: "mode", message: "Mode không nằm trong danh sách được hỗ trợ." });
  }

  validateTaxonomy(unit.subject, "subject", errors);
  validateTaxonomy(unit.chapter, "chapter", errors);
  if (!isNonEmptyString(unit.code)) errors.push({ path: "code", message: "Mã bài không được để trống." });
  if (!isNonEmptyString(unit.title)) errors.push({ path: "title", message: "Tiêu đề bài học không được để trống." });
  validateOptionalString(unit, "summary", "summary", errors, { maxLength: 300 });

  if (!Object.hasOwn(unit, "tags")) unit.tags = [];
  if (!Array.isArray(unit.tags)) {
    errors.push({ path: "tags", message: "tags phải là một mảng chuỗi." });
  } else {
    unit.tags.forEach((tag, index) => {
      if (typeof tag !== "string" || tag.trim().length === 0) {
        errors.push({ path: `tags[${index}]`, message: "Thẻ phải là chuỗi không rỗng." });
      }
    });
  }

  if (!Object.hasOwn(unit, "order")) unit.order = 0;
  if (typeof unit.order !== "number" || !Number.isFinite(unit.order)) {
    errors.push({ path: "order", message: "Thứ tự phải là một số hữu hạn." });
  }
  if (Object.hasOwn(unit, "ext") && !isRecord(unit.ext)) {
    errors.push({ path: "ext", message: "ext phải là một object." });
  }

  if (!Array.isArray(unit.sections) || unit.sections.length === 0) {
    errors.push({ path: "sections", message: "Bài học phải có ít nhất một mục con." });
    return;
  }

  const sectionIds = new Set();
  unit.sections.forEach((section, sectionIndex) => {
    const sectionPath = `sections[${sectionIndex}]`;
    if (!isRecord(section)) {
      errors.push({ path: sectionPath, message: "Mục con phải là một object." });
      return;
    }
    checkAdditionalProperties(section, ["id", "label", "title", "blocks"], sectionPath, errors);
    checkSlug(section.id, `${sectionPath}.id`, errors);
    if (typeof section.id === "string") {
      if (sectionIds.has(section.id)) {
        errors.push({ path: `${sectionPath}.id`, message: `Mã mục "${section.id}" bị trùng trong bài.` });
      }
      sectionIds.add(section.id);
    }
    if (!isNonEmptyString(section.label)) errors.push({ path: `${sectionPath}.label`, message: "Nhãn mục không được để trống." });
    if (!isNonEmptyString(section.title)) errors.push({ path: `${sectionPath}.title`, message: "Tiêu đề mục không được để trống." });
    if (!Array.isArray(section.blocks)) {
      errors.push({ path: `${sectionPath}.blocks`, message: "blocks phải là một mảng." });
      return;
    }
    section.blocks.forEach((block, blockIndex) =>
      validateBlock(block, `${sectionPath}.blocks[${blockIndex}]`, errors, warnings)
    );
  });
}

export function validateUnit(input) {
  const errors = [];
  const warnings = [];
  let source = input;

  if (typeof input === "string") {
    try {
      source = JSON.parse(input);
    } catch {
      return {
        ok: false,
        errors: [{
          path: "$",
          message: "JSON không hợp lệ: không phân tích được cú pháp."
        }],
        warnings,
        normalized: null,
        bytes: 0
      };
    }
  }

  let normalized;
  try {
    normalized = cloneJson(source);
  } catch {
    return {
      ok: false,
      errors: [{ path: "$", message: "Dữ liệu không thể chuẩn hóa thành JSON." }],
      warnings,
      normalized: null,
      bytes: 0
    };
  }
  if (!isRecord(normalized)) {
    return {
      ok: false,
      errors: [{ path: "$", message: "Dữ liệu unit phải là một object JSON." }],
      warnings,
      normalized: null,
      bytes: 0
    };
  }

  delete normalized.updatedAt;
  delete normalized.updatedBy;
  validateUnitShape(normalized, errors, warnings);

  let bytes = 0;
  try {
    bytes = new TextEncoder().encode(JSON.stringify(normalized)).length;
  } catch {
    errors.push({ path: "$", message: "Không tính được dung lượng JSON." });
  }
  if (bytes > MAX_UNIT_BYTES) {
    errors.push({
      path: "$",
      message: `Dung lượng unit hiện tại là ${bytes} byte, vượt giới hạn ${MAX_UNIT_BYTES} byte.`
    });
  }

  return { ok: errors.length === 0, errors, warnings, normalized, bytes };
}
