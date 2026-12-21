import assert from 'node:assert/strict';
import {releaseInfo, validatePackageMetadata, UPDATE_ASSET, RELEASE_PAGE} from '../updateModel.js';
const asset = {name: UPDATE_ASSET, state: 'uploaded', size: 123, digest: `sha256:${'a'.repeat(64)}`,
    browser_download_url: `${RELEASE_PAGE}/download/v43/${UPDATE_ASSET}`};
const release = {tag_name: 'v43', draft: false, prerelease: false, assets: [asset]};
assert.equal(releaseInfo(release, 42).version, 43);
assert.equal(releaseInfo(release, 43).newer, false);
assert.throws(() => releaseInfo({...release, prerelease: true}, 42));
assert.throws(() => releaseInfo({...release, tag_name: 'v43.0'}, 42));
assert.throws(() => releaseInfo({...release, assets: [{...asset, digest: null}]}, 42));
assert.throws(() => releaseInfo({...release, assets: [{...asset, browser_download_url: 'https://example.com/update.zip'}]}, 42));
assert.throws(() => releaseInfo({...release, assets: [asset, asset]}, 42));
assert.throws(() => releaseInfo({...release, assets: [{...asset, size: 25 * 1024 * 1024}]}, 42));
const metadata = {uuid: 'forma-widgets@forma.desktop', version: 43, 'shell-version': ['51']};
assert.ok(validatePackageMetadata(metadata, 43, '51'));
assert.ok(!validatePackageMetadata(metadata, 44, '51'));
assert.ok(!validatePackageMetadata(metadata, 43, '50'));
assert.ok(!validatePackageMetadata({...metadata, uuid: 'other@example.com'}, 43, '51'));
console.log('Release versions, trusted asset, checksums, UUID and compatibility checks passed.');
