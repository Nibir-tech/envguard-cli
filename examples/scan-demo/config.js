// Demo input for `envguard scan --path examples/scan-demo`.
// The apiKey value below is a made-up string that only *looks* like a credential,
// so the scanner has something to report. It is not a real key for any service.
export const config = {
  region: 'eu-west-1',
  apiKey: 'Zx9fQ2mL7vB4nR8tK1wY6pC3',
};

// Reading secrets from the environment is the right pattern and is not reported.
export const token = process.env.API_TOKEN;
