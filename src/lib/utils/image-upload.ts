import { createClient } from "@/lib/supabase/client";

/**
 * Nén ảnh xuống kích thước gọn nhẹ trên trình duyệt (tối ưu 4G),
 * thử upload lên Supabase Storage bucket "chat-images", nếu chưa cấu hình bucket
 * thì trả về Data URL đã nén để vẫn gửi ảnh trực tiếp trong Box Chat.
 */
async function compressImageToBlob(
  file: File
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not supported"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Image compression failed"));
              return;
            }
            resolve({ blob, dataUrl });
          },
          "image/jpeg",
          0.72
        );
      };
      img.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.readAsDataURL(file);
  });
}

export async function uploadChatImage(
  conversationId: string,
  file: File
): Promise<string> {
  return uploadCompressedImage(`chat/${conversationId}`, file);
}

/**
 * Nén và lưu ảnh xác minh (Thẻ sinh viên, GPLX/biển số xe) lên Supabase Storage,
 * tự động fallback sang Data URL nén nếu bucket chưa được tạo.
 */
export async function uploadVerificationImage(
  folder: string,
  file: File
): Promise<string> {
  return uploadCompressedImage(`verification/${folder}`, file);
}

async function uploadCompressedImage(
  prefix: string,
  file: File
): Promise<string> {
  const { blob, dataUrl } = await compressImageToBlob(file);
  try {
    const supabase = createClient();
    const path = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
    const { error } = await supabase.storage
      .from("chat-images")
      .upload(path, blob, { contentType: "image/jpeg", upsert: false });

    if (!error) {
      const { data } = supabase.storage.from("chat-images").getPublicUrl(path);
      if (data?.publicUrl) return data.publicUrl;
    }
  } catch {
    // Fallback to compressed Data URL when Storage bucket is not yet created
  }
  return dataUrl;
}
