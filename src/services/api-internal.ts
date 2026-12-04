import axios from "axios";

/** As rotas /api deste app, chamadas pelo navegador. */
export const apiInternal = axios.create({ baseURL: "/api" });

/** As rotas respondem o erro em texto; ele vira a mensagem do erro, seja qual for o formato da resposta. */
apiInternal.interceptors.response.use(undefined, async (error) => {
  if (!axios.isAxiosError(error) || !error.response) return Promise.reject(error);
  let body: unknown = error.response.data;
  if (body instanceof ArrayBuffer) body = new TextDecoder().decode(body);
  else if (body instanceof Blob) body = await body.text();
  else if (body instanceof ReadableStream) body = await new Response(body).text();
  const message = typeof body === "string" && body.trim() ? body : `Erro ${error.response.status}`;
  return Promise.reject(new Error(message));
});
