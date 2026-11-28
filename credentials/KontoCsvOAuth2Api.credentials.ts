import type { ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * The existing KontoCSV Better Auth OAuth server handles signup, login, SSO
 * and return-to-connector consent. n8n supplies the OAuth callback URL.
 * A dedicated client must be registered for this callback; do not enable
 * global open DCR or embed client secrets in this public package.
 */
export class KontoCsvOAuth2Api implements ICredentialType {
  name = 'kontoCsvOAuth2Api';
  displayName = 'KontoCSV OAuth2 API';
  icon = 'file:../nodes/KontoCsv/kontocsv.svg' as const;
  documentationUrl = 'https://www.kontocsv.de/en/signup';
  extends = ['oAuth2Api'];
  properties: INodeProperties[] = [
    {
      displayName: 'Authorization URL',
      name: 'authUrl',
      type: 'hidden',
      default: 'https://www.kontocsv.de/api/auth/oauth2/authorize',
    },
    {
      displayName: 'Access Token URL',
      name: 'accessTokenUrl',
      type: 'hidden',
      default: 'https://www.kontocsv.de/api/auth/oauth2/token',
    },
    {
      displayName: 'Scope',
      name: 'scope',
      type: 'hidden',
      default: 'mcp:tools',
    },
    {
      displayName: 'Grant Type',
      name: 'grantType',
      type: 'hidden',
      default: 'pkce',
    },
  ];
}
