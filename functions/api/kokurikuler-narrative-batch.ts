import {
  handleKokurikulerBatchNarrativeRequest,
  type CfGeminiEnv,
} from '../../shared/cloudflareGemini';

export const onRequest = (context: {
  request: Request;
  env: CfGeminiEnv;
}): Promise<Response> => {
  return handleKokurikulerBatchNarrativeRequest(context.request, context.env);
};
