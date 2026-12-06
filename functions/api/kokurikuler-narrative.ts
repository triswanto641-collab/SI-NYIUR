import {
  handleKokurikulerNarrativeRequest,
  type CfGeminiEnv,
} from '../../shared/cloudflareGemini';

export const onRequest = (context: {
  request: Request;
  env: CfGeminiEnv;
}): Promise<Response> => {
  return handleKokurikulerNarrativeRequest(context.request, context.env);
};
