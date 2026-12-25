export function buildSixtyDayRefreshMessage(params: {
  factoryCode: string;
  factoryName: string;
  contactName: string;
}): {
  templateName: string;
  languageCode: string;
  renderedPreview: string;
  components: Array<Record<string, unknown>>;
} {
  const renderedPreview =
    `Assalamu Alaikum ${params.contactName}, UtpadonIndex Verified (${params.factoryCode}) ` +
    `theke bolchi. ${params.factoryName}-er profile update korte 15 second shomoy din: ` +
    `Ekhon ki export/production slot open ache? Kono notun machinery, solar, ba raw material lagbe? ` +
    `Text ba chhoto voice note-e reply korun. Dhonnobad!`;

  return {
    templateName: "utpadonindex_60d_refresh",
    languageCode: "en",
    renderedPreview,
    components: [
      {
        type: "body",
        parameters: [
          { type: "text", text: params.contactName },
          { type: "text", text: params.factoryCode },
          { type: "text", text: params.factoryName },
        ],
      },
    ],
  };
}
