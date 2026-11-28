import type { ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * Uses the existing Better Auth OAuth provider and the n8n hosted client
 * registration policy. New customers sign up or log in via KontoCSV and
 * return to the same n8n credential after consent. S256 PKCE is enforced
 * server-side; no client secret or user data is embedded in this package.
 */
export class KontoCsvOAuth2Api implements ICredentialType {
  name = 'kontoCsvOAuth2Api';
  displayName = 'KontoCSV OAuth2 API';
  icon = 'file:../nodes/KontoCsv/kontocsv.svg' as const;
  documentationUrl = 'https://www.kontocsv.de/en/signup';
  extends = ['oAuth2Api'];
  properties: INodeProperties[] = [
    {
      displayName: 'Use Dynamic Client Registration',
      name: 'useDynamicClientRegistration',
      type: 'hidden',
      default: true,
    },
    {
      displayName: 'Server URL',
      name: 'serverUrl',
      type: 'hidden',
      default: 'https://www.kontocsv.de/api/mcp/claude',
    },
    {
      displayName: 'Grant Type',
      name: 'grantType',
      type: 'hidden',
      default: 'pkce',
    },
  ];
}
