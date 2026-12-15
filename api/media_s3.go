package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
)

type bucketMedia struct {
	window         imageWindow
	client         *s3.Client
	bucket, prefix string
}

func openBucket(ctx context.Context) (*bucketMedia, error) {
	bucket, region := os.Getenv("WAVE2D_S3_BUCKET"), env("AWS_REGION", os.Getenv("AWS_DEFAULT_REGION"))
	if !regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$`).MatchString(bucket) || strings.Contains(bucket, "..") || region == "" {
		return nil, errors.New("set WAVE2D_S3_BUCKET and AWS_REGION")
	}
	prefix := strings.TrimSuffix(env("WAVE2D_S3_PREFIX", "wave2d/media"), "/")
	if !regexp.MustCompile(`^[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*$`).MatchString(prefix) || len(prefix) > 512 {
		return nil, errors.New("invalid WAVE2D_S3_PREFIX")
	}
	endpoint := os.Getenv("WAVE2D_S3_ENDPOINT")
	if endpoint != "" {
		u, err := url.Parse(endpoint)
		if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
			u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "localhost" || net.ParseIP(u.Hostname()).IsLoopback())) {
			return nil, errors.New("WAVE2D_S3_ENDPOINT requires HTTPS (HTTP only on loopback), without credentials, query or fragment")
		}
	}
	style := env("WAVE2D_S3_PATH_STYLE", "0")
	if style != "0" && style != "1" {
		return nil, errors.New("WAVE2D_S3_PATH_STYLE must be 0 or 1")
	}
	cfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(region), config.WithRetryMaxAttempts(2))
	if err != nil {
		return nil, errors.New("could not load AWS SDK configuration")
	}
	c := s3.NewFromConfig(cfg, func(o *s3.Options) {
		o.BaseEndpoint = nil // use only the endpoint validated above, or AWS region defaults
		if endpoint != "" {
			o.BaseEndpoint = aws.String(endpoint)
		}
		o.UsePathStyle = style == "1"
	})
	return &bucketMedia{client: c, bucket: bucket, prefix: prefix + "/"}, nil
}

// HEAD may report a missing key as NotFound. A 403 or transport failure must
// never be interpreted as an absent object.
func bucketError(err error) error {
	var svc smithy.APIError
	if errors.As(err, &svc) {
		switch svc.ErrorCode() {
		case "NotFound", "NoSuchKey":
			return fs.ErrNotExist
		default:
			return fmt.Errorf("S3 request failed (%s)", svc.ErrorCode())
		}
	}
	return errors.New("S3 request failed; check connectivity, credentials and bucket settings")
}

func (m *bucketMedia) key(id string) *string { return aws.String(m.prefix + id) }
func (m *bucketMedia) get(ctx context.Context, id string) ([]byte, error) {
	if !imageKey.MatchString(id) {
		return nil, fs.ErrInvalid
	}
	out, err := m.client.GetObject(ctx, &s3.GetObjectInput{Bucket: &m.bucket, Key: m.key(id)})
	if err != nil {
		return nil, bucketError(err)
	}
	defer out.Body.Close()
	return checkedBytes(out.Body, id, aws.ToInt64(out.ContentLength))
}
func (m *bucketMedia) size(ctx context.Context, id string) (int64, error) {
	if !imageKey.MatchString(id) {
		return 0, fs.ErrInvalid
	}
	out, err := m.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: &m.bucket, Key: m.key(id)})
	if err != nil {
		return 0, bucketError(err)
	}
	return aws.ToInt64(out.ContentLength), nil
}
func (m *bucketMedia) put(ctx context.Context, id string, b []byte, mime string) error {
	if !imageKey.MatchString(id) || id != imageDigest(b) {
		return fs.ErrInvalid
	}
	_, err := m.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket: &m.bucket, Key: m.key(id), Body: bytes.NewReader(b), ContentType: &mime, ContentLength: aws.Int64(int64(len(b))),
	})
	if err != nil {
		return bucketError(err)
	}
	return nil
}
func (m *bucketMedia) walk(ctx context.Context, visit func(string) error) error {
	pages := s3.NewListObjectsV2Paginator(m.client, &s3.ListObjectsV2Input{Bucket: &m.bucket, Prefix: &m.prefix})
	for pages.HasMorePages() {
		out, err := pages.NextPage(ctx)
		if err != nil {
			return bucketError(err)
		}
		for _, obj := range out.Contents {
			id, ok := strings.CutPrefix(aws.ToString(obj.Key), m.prefix)
			if ok && imageKey.MatchString(id) {
				if err := visit(id); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func (m *bucketMedia) probe(ctx context.Context) error {
	_, err := m.client.ListObjectsV2(ctx, &s3.ListObjectsV2Input{Bucket: &m.bucket, Prefix: &m.prefix, MaxKeys: aws.Int32(1)})
	if err != nil {
		return bucketError(err)
	}
	return nil
}

func localStore(dir string) localMedia { return localMedia{filepath.Join(dir, ".media")} }

func configuredMedia(dir string) (mediaStore, error) {
	switch env("WAVE2D_MEDIA_STORAGE", "local") {
	case "local":
		if dir == "" {
			return nil, nil
		}
		return localStore(dir), nil
	case "s3":
		if dir == "" {
			return nil, errors.New("S3 media requires WAVE2D_SLIDES_DIR for revisions")
		}
		ctx, cancel := context.WithTimeout(context.Background(), 9*time.Second)
		defer cancel()
		m, err := openBucket(ctx)
		if err != nil {
			return nil, err
		}
		if err = m.probe(ctx); err != nil {
			return nil, err
		}
		return m, nil
	default:
		return nil, errors.New("WAVE2D_MEDIA_STORAGE must be local or s3")
	}
}
