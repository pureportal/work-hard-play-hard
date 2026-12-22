export interface MultipartBody {
  payload: Buffer;
  contentType: string;
}

export async function multipart(field: string, file: File): Promise<MultipartBody> {
  const form = new FormData();
  form.set(field, file);
  const request = new Request("http://localhost/", { method: "POST", body: form });
  return { payload: Buffer.from(await request.arrayBuffer()), contentType: request.headers.get("content-type") ?? "" };
}
