import { Readable } from "node:stream";
import type { UploadApiResponse } from "cloudinary";
import { cloudinary, isCloudinaryConfigured } from "../../config/cloudinary.js";
import { env } from "../../config/env.js";
import { ValidationError } from "../errors/AppError.js";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_VIDEO_SIZE = 25 * 1024 * 1024; // 25MB
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024; // 10MB

export function verifyMagicBytes(buffer: Buffer | undefined, mimetype: string): boolean {
  if (!buffer || buffer.length < 4) return false;
  switch (mimetype) {
    case "image/jpeg":
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case "image/webp":
      return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
    case "application/pdf":
      return buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-";
    case "video/mp4":
    case "video/quicktime": {
      if (buffer.length < 12) return false;
      const box = buffer.toString("ascii", 4, 8);
      return box === "ftyp" || box === "moov" || box === "wide" || box === "mdat";
    }
    case "video/webm":
      return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    default:
      return false;
  }
}

function assertMagicBytes(file: Express.Multer.File) {
  if (!verifyMagicBytes(file.buffer, file.mimetype)) {
    throw new ValidationError("Nội dung tệp không hợp lệ hoặc không khớp định dạng khai báo");
  }
}

export type UploadedImage = {
  imageUrl: string;
  publicId: string;
  width: number;
  height: number;
  format: string;
  bytes: number;
};

export type UploadedVideo = {
  videoUrl: string;
  publicId: string;
  duration?: number;
  format: string;
  bytes: number;
};

// A slow uplink keeps the connection open long enough for something in between to drop it, so a
// reset here says nothing about the file being valid. Cloudinary's own rejections (bad key,
// unsupported format, size limit) are permanent and must not be retried.
const RETRYABLE_NETWORK_CODES = new Set(["ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNABORTED", "ENOTFOUND", "EAI_AGAIN"]);
const UPLOAD_RETRY_DELAYS_MS = [1_000, 3_000];

export function networkErrorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && RETRYABLE_NETWORK_CODES.has(code)) return code;
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message === "string" && message.toLowerCase().includes("socket hang up")) return "ECONNRESET";
  return null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function uploadOnce(options: Record<string, unknown>, buffer: Buffer): Promise<UploadApiResponse> {
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const upload = cloudinary.uploader.upload_stream(options, (error, uploaded) => {
      if (error) return reject(error);
      if (!uploaded) return reject(new Error("Cloudinary did not return an upload result"));
      resolve(uploaded);
    });
    Readable.from(buffer).pipe(upload);
  });
}

async function uploadStream(
  options: Record<string, unknown>,
  buffer: Buffer
): Promise<UploadApiResponse> {
  if (!isCloudinaryConfigured) {
    throw new ValidationError("Chưa cấu hình Cloudinary");
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= UPLOAD_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await uploadOnce(options, buffer);
    } catch (error) {
      lastError = error;
      const code = networkErrorCode(error);
      if (!code || attempt === UPLOAD_RETRY_DELAYS_MS.length) break;
      console.warn(`Cloudinary upload failed with ${code}, retrying (${attempt + 1}/${UPLOAD_RETRY_DELAYS_MS.length})`);
      await sleep(UPLOAD_RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastError;
}

/** Appends the underlying cause so the API response is diagnosable without reading server logs. */
function withCause(message: string, error: unknown): string {
  const code = networkErrorCode(error) ?? (error as { http_code?: unknown } | null)?.http_code;
  const detail = (error as { message?: unknown } | null)?.message;
  if (code) return `${message} (${code})`;
  return typeof detail === "string" && detail ? `${message}: ${detail}` : message;
}

export const cloudinaryService = {
  async uploadCourtImage(file: Express.Multer.File, courtId: string): Promise<UploadedImage> {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chi chap nhan anh JPEG, PNG hoac WebP");
    }
    assertMagicBytes(file);
    if (file.size > MAX_IMAGE_SIZE) {
      throw new ValidationError("Ảnh tối đa 5MB");
    }
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        {
          folder: `${env.CLOUDINARY_FOLDER}/courts/${courtId}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          unique_filename: true,
          overwrite: false
        },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary upload failed", error);
      throw new ValidationError(withCause("Không thể tải ảnh lên Cloudinary", error));
    }

    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes
    };
  },

  async uploadServiceImage(file: Express.Multer.File, partnerId: string): Promise<UploadedImage> {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chi chap nhan anh JPEG, PNG hoac WebP");
    }
    assertMagicBytes(file);
    if (file.size > MAX_IMAGE_SIZE) {
      throw new ValidationError("Ảnh tối đa 5MB");
    }
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        {
          folder: `${env.CLOUDINARY_FOLDER}/services/${partnerId}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          unique_filename: true,
          overwrite: false
        },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary service image upload failed", error);
      throw new ValidationError(withCause("Không thể tải ảnh sản phẩm lên Cloudinary", error));
    }

    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes
    };
  },

  async uploadBlogCover(file: Express.Multer.File): Promise<UploadedImage> {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chi chap nhan anh JPEG, PNG hoac WebP");
    }
    assertMagicBytes(file);
    if (file.size > MAX_IMAGE_SIZE) {
      throw new ValidationError("Ảnh tối đa 5MB");
    }
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        {
          folder: `${env.CLOUDINARY_FOLDER}/blogs`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          unique_filename: true,
          overwrite: false
        },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary blog cover upload failed", error);
      throw new ValidationError(withCause("Không thể tải ảnh bìa lên Cloudinary", error));
    }

    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes
    };
  },

  /**
   * A partner's verification document (business licence, operating permit): a photo or a PDF. PDFs go up as raw
   * files so they are served as they are; Cloudinary accounts that block PDF delivery must allow it in Settings >
   * Security.
   */
  async uploadPartnerDocument(file: Express.Multer.File, partnerId: string): Promise<{ url: string; publicId: string; bytes: number }> {
    const isPdf = file.mimetype === "application/pdf";
    if (!isPdf && !ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chỉ chấp nhận ảnh JPEG, PNG, WebP hoặc file PDF");
    }
    assertMagicBytes(file);
    if (file.size > MAX_DOCUMENT_SIZE) throw new ValidationError("Giấy tờ tối đa 10MB");
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        isPdf
          ? { folder: `${env.CLOUDINARY_FOLDER}/partner-documents/${partnerId}`, resource_type: "raw", unique_filename: true }
          : {
              folder: `${env.CLOUDINARY_FOLDER}/partner-documents/${partnerId}`,
              resource_type: "image",
              allowed_formats: ["jpg", "jpeg", "png", "webp"],
              unique_filename: true,
              transformation: [{ width: 2400, height: 2400, crop: "limit", quality: "auto:good" }]
            },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary partner document upload failed", error);
      throw new ValidationError(withCause("Không tải được giấy tờ lên Cloudinary", error));
    }
    return { url: result.secure_url, publicId: result.public_id, bytes: result.bytes };
  },

  async uploadAvatar(file: Express.Multer.File, userId: string): Promise<UploadedImage> {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chi chap nhan anh JPEG, PNG hoac WebP");
    }
    assertMagicBytes(file);
    if (file.size > MAX_IMAGE_SIZE) {
      throw new ValidationError("Ảnh tối đa 5MB");
    }
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        {
          folder: `${env.CLOUDINARY_FOLDER}/avatars/${userId}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          unique_filename: true,
          overwrite: true,
          transformation: [{ width: 512, height: 512, crop: "limit", quality: "auto:good" }]
        },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary avatar upload failed", error);
      throw new ValidationError(withCause("Không thể tải ảnh đại diện lên Cloudinary", error));
    }
    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes
    };
  },

  async uploadChatImage(file: Express.Multer.File, postId: string): Promise<UploadedImage> {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chi chap nhan anh JPEG, PNG hoac WebP");
    }
    assertMagicBytes(file);
    if (file.size > MAX_IMAGE_SIZE) {
      throw new ValidationError("Ảnh tối đa 5MB");
    }
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        {
          folder: `${env.CLOUDINARY_FOLDER}/team-chat/${postId}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          unique_filename: true,
          overwrite: false
        },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary chat image upload failed", error);
      throw new ValidationError(withCause("Không thể tải ảnh chat lên Cloudinary", error));
    }
    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes
    };
  },

  async uploadChatVideo(file: Express.Multer.File, postId: string): Promise<UploadedVideo> {
    if (!ALLOWED_VIDEO_TYPES.has(file.mimetype)) {
      throw new ValidationError("Chi chap nhan video MP4, WebM hoac MOV");
    }
    assertMagicBytes(file);
    if (file.size > MAX_VIDEO_SIZE) {
      throw new ValidationError("Video tối đa 25MB");
    }
    let result: UploadApiResponse;
    try {
      result = await uploadStream(
        {
          folder: `${env.CLOUDINARY_FOLDER}/team-chat/${postId}`,
          resource_type: "video",
          allowed_formats: ["mp4", "webm", "mov"],
          unique_filename: true,
          overwrite: false,
          eager: [{ format: "jpg", transformation: [{ width: 320, height: 240, crop: "fill" }] }]
        },
        file.buffer
      );
    } catch (error) {
      console.error("Cloudinary chat video upload failed", error);
      throw new ValidationError(withCause("Không thể tải video chat lên Cloudinary", error));
    }
    const thumbnailUrl = Array.isArray((result as unknown as { eager?: Array<{ secure_url?: string }> }).eager)
      ? (result as unknown as { eager?: Array<{ secure_url?: string }> }).eager?.[0]?.secure_url
      : undefined;
    return {
      videoUrl: result.secure_url,
      publicId: result.public_id,
      duration: result.duration,
      format: result.format,
      bytes: result.bytes
    } as UploadedVideo & { thumbnailUrl?: string } as UploadedVideo;
  },

  async deleteImage(publicId?: string | null) {
    if (!publicId || !isCloudinaryConfigured) return;
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
    } catch (error) {
      console.error("Cloudinary delete failed", error);
    }
  },

  async deleteVideo(publicId?: string | null) {
    if (!publicId || !isCloudinaryConfigured) return;
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: "video", invalidate: true });
    } catch (error) {
      console.error("Cloudinary video delete failed", error);
    }
  }
};
