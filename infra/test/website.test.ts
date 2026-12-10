import assert from 'node:assert/strict';
import { test } from 'node:test';
import { App, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { Website, WEBSITE_DOMAIN, WebsiteProps } from '../lib/website';

const env = { account: '111111111111', region: 'ap-southeast-2' };
const certificateArn = 'arn:aws:acm:us-east-1:111111111111:certificate/0a1b2c3d-0000';

const synth = (props?: WebsiteProps) => {
  const stack = new Stack(new App(), 'T', { env });
  new Website(stack, 'Website', props);
  return Template.fromStack(stack);
};

test('the bucket is private and only CloudFront reads it', () => {
  const template = synth();
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
    WebsiteConfiguration: Match.absent(),
  });
  template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
});

test('HTTPS only, with security headers', () => {
  const template = synth();
  template.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      DefaultRootObject: 'index.html',
      DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
    }),
  });
  template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
    ResponseHeadersPolicyConfig: Match.objectLike({
      SecurityHeadersConfig: Match.objectLike({
        ContentSecurityPolicy: Match.objectLike({
          ContentSecurityPolicy: Match.stringLikeRegexp("default-src 'none'"),
        }),
        StrictTransportSecurity: Match.objectLike({ IncludeSubdomains: false }),
      }),
    }),
  });
});

test('no custom domain until there is a certificate', () => {
  synth().hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({ Aliases: Match.absent() }),
  });
});

test('with a certificate, serves the domain over TLS 1.2 or newer', () => {
  synth({ certificateArn }).hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      Aliases: [WEBSITE_DOMAIN],
      ViewerCertificate: Match.objectLike({
        AcmCertificateArn: certificateArn,
        MinimumProtocolVersion: 'TLSv1.2_2021',
      }),
    }),
  });
});

test('rejects a certificate from the wrong region without echoing it', () => {
  const wrong = certificateArn.replace('us-east-1', 'ap-southeast-2');
  assert.throws(
    () => synth({ certificateArn: wrong }),
    (error: Error) => /us-east-1/.test(error.message) && !error.message.includes('111111111111'),
  );
});
