import { PublicForm } from "../../../../components/public-form";
export default async function Page({ params }: { params: Promise<{ surveyId: string; formId: string }> }) {
  const { surveyId, formId } = await params;
  return <PublicForm surveyId={surveyId} formId={formId} />;
}
