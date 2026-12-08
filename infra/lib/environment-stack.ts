import { Stack, StackProps, Tags } from 'aws-cdk-lib';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

export interface EnvironmentStackProps extends StackProps {
  stage: 'dev' | 'prod';
}

/** Per-environment resources. Later phases add to this. */
export class EnvironmentStack extends Stack {
  constructor(scope: Construct, id: string, props: EnvironmentStackProps) {
    super(scope, id, props);

    Tags.of(this).add('app', 'cts-fitness');
    Tags.of(this).add('stage', props.stage);

    // CloudFormation will not create an empty stack; this proves the pipeline.
    new ssm.StringParameter(this, 'Stage', {
      parameterName: `/cts/${props.stage}/stage`,
      stringValue: props.stage,
    });
  }
}
