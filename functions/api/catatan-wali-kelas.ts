import {
  handleCatatanWaliKelasRequest,
  type CfGeminiEnv,
} from '../../shared/cloudflareGemini';

export const onRequest = (context: {
  request: Request;
  env: CfGeminiEnv;
}): Promise<Response> => {
  return handleCatatanWaliKelasRequest(context.request, context.env);
};
