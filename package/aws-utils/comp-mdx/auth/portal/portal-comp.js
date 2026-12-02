import { compDefine } from '../../../../../main/comp-doc/registry/comp-registry.js';
import { AwsAuthAdminPortal } from './AwsAuthAdminPortal.jsx';

// The portal Accounts of a Cognito auth provider (../../../doc/README.md#the-portal-accounts): the
// console of the account admin as an app in the whole window, provided by every object of the type
// aws-utils.auth-cognito (portalList in ../../../type.yaml). It draws the standard switcher in its own bar.
export const AwsAuthAdminPortalDefine = compDefine(AwsAuthAdminPortal, {
  placementList: ['portal'],
  expose: {
    meta: { label: 'Auth provider: the portal Accounts', description: 'The accounts of a user pool and their roles, the requests for an account: the console of the account admin as an app', isNotInDoc: true },
    portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
  },
});
