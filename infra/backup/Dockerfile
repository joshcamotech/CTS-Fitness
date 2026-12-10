FROM public.ecr.aws/lambda/nodejs:22

# pg_dump must be at least as new as the database server.
RUN dnf install -y postgresql17 && dnf clean all

COPY index.js ${LAMBDA_TASK_ROOT}/

CMD ["index.handler"]
