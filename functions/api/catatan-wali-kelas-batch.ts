import {
  handleCatatanWaliKelasBatchRequest,
  type CfGeminiEnv,
} from '../../shared/cloudflareGemini';

export const onRequest = (context: {
  request: Request;
  env: CfGeminiEnv;
}): Promise<Response> => {
  return handleCatatanWaliKelasBatchRequest(context.request, context.env);
};
